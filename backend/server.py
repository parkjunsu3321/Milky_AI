"""Electron 앱이 호출하는 로컬 API 서버 (127.0.0.1 전용)."""
import os
import secrets
import threading
import time
import traceback
import uuid
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import llm_tasks as tasks
from . import store
from .lecture_html import math_to_html, render

ROOT = Path(__file__).resolve().parent.parent
app = FastAPI()
TOKEN = os.getenv("STUDY_TOKEN")  # Electron이 실행마다 만들어 요청 헤더로 넣는다. 없으면(테스트·개발) 검사 안 함


@app.middleware("http")
async def _auth(request: Request, call_next):
    """같은 PC의 다른 프로그램이 포트를 찾아 API를 부르지 못하게 한다(health는 Electron 기동 확인용)."""
    p = request.url.path
    if TOKEN and p.startswith("/api/") and p != "/api/health" \
            and not secrets.compare_digest(request.headers.get("x-study-token", ""), TOKEN):
        return JSONResponse({"detail": "인증 필요"}, status_code=403)
    return await call_next(request)


@app.exception_handler(FileNotFoundError)  # 없는(지워진) 프로젝트 요청은 500 대신 404
def _missing(_req, _exc):
    return JSONResponse({"detail": "프로젝트 없음"}, status_code=404)


# ------------------------------------------------------------------ 백그라운드 작업
JOBS: dict[str, dict] = {}
JOB_LIMIT = 15 * 60  # 이보다 오래 걸리면 기다림을 끝내고 오류로 알린다(LLM 응답이 안 올 때)
# ponytail: 스레드는 강제로 못 멈춘다. 취소·시간 초과는 기다림만 끝내고, 결과 저장은 작업마다 cancelled()로 막는다.


def _alive(j: dict) -> bool:
    return j["status"] == "running" and time.time() - j["started"] < JOB_LIMIT


def run_job(fn, key: str | None = None) -> str:
    """fn을 뒤에서 돌린다. 같은 key의 작업이 아직 돌고 있으면 새로 만들지 않고 그 id를 준다."""
    with store.lock:
        for jid, j in JOBS.items():
            if key and j.get("key") == key and _alive(j):
                j["cancel"] = False  # 취소했다가 다시 요청하면 이어서 쓴다
                return jid
        jid = uuid.uuid4().hex
        JOBS[jid] = {"status": "running", "started": time.time(), "key": key, "cancel": False}

    def work():
        _cur.jid = jid
        try:
            JOBS[jid].update(status="done", result=fn())
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            JOBS[jid].update(status="error", error=f"{type(e).__name__}: {e}")

    threading.Thread(target=work, daemon=True).start()
    return jid


_cur = threading.local()


def cancelled(key: str | None = None) -> bool:
    """작업 스레드 안: 이 작업이 취소됐거나 시간이 지나 버려졌으면 True(뒤늦게 결과를 덮어쓰지 않게).
    작업 밖: key로 아직 도는 작업 중 취소된 것이 있는지."""
    j = JOBS.get(getattr(_cur, "jid", None))
    if j is not None:
        return j["cancel"] or not _alive(j)
    return any(j.get("key") == key and j.get("cancel") and j["status"] == "running" for j in JOBS.values())


@app.get("/api/jobs/{jid}")
def job(jid: str):
    j = JOBS.get(jid)
    if not j:
        raise HTTPException(404)
    if j["status"] == "running" and not _alive(j):
        j.update(status="error", error=f"{JOB_LIMIT // 60}분이 지나도 끝나지 않아 기다림을 멈췄습니다. 다시 시도해 주세요.")
    return j


@app.delete("/api/jobs/{jid}")
def cancel_job(jid: str):
    """화면의 기다림을 멈춘다. 작업은 끝까지 돌 수 있지만 cancelled()를 보는 작업은 결과를 버린다."""
    if jid in JOBS:
        JOBS[jid]["cancel"] = True
    return {"ok": True}


# ------------------------------------------------------------------ 헬퍼
def get_chapter(plan: dict, cid: str) -> dict:
    for c in plan["chapters"] + plan.get("extras", []):
        if c["id"] == cid:
            return c
    raise HTTPException(404, "챕터 없음")


def project_view(pid: str) -> dict:
    try:
        plan = store.load_plan(pid)
    except (FileNotFoundError, ValueError):
        raise HTTPException(404, "프로젝트 없음")
    progress = store.load_progress(pid)
    status = store.chapter_status(plan, progress)

    def row(c: dict, st: str) -> dict:
        p = progress["chapters"].get(c["id"], {})
        return {**c, "status": st, "best_ratio": p.get("best_ratio", 0),
                "attempts": len(p.get("attempts", [])),
                "has_lecture": (store.project_dir(pid) / f'lecture_{c["id"]}.html').exists()}
    chapters = [row(c, status[c["id"]]) for c in plan["chapters"]]
    extras = [row(c, store.extra_status(progress, c["id"])) for c in plan.get("extras", [])]
    return {"id": pid, "plan": {**plan, "chapters": chapters, "extras": extras},
            "pass_ratio": store.PASS_RATIO, "max_extras": MAX_EXTRAS}


def lecture_files(pid: str, cid: str) -> tuple[Path, Path]:
    d = store.project_dir(pid)
    store._safe(cid)
    return d / f"lecture_{cid}.json", d / f"lecture_{cid}.html"


def learner_of(pid: str, plan: dict, cid: str) -> dict:
    """학습자 역량(#5) + 개념 숙달·누적 약점(#4)."""
    cp = store.load_progress(pid)["chapters"].get(cid)
    return store.learner_profile(plan, cp)


# ------------------------------------------------------------------ 프로젝트
class NewProject(BaseModel):
    background: str
    goal: str


@app.get("/api/health")
def health():
    return {"ok": True, "keys": bool(os.getenv("OPENAI_API_KEY") and os.getenv("TAVILY_API_KEY"))}


@app.get("/api/projects")
def projects():
    return store.list_projects()


@app.post("/api/projects")
def create_project(body: NewProject):
    if not body.background.strip() or not body.goal.strip():
        raise HTTPException(400, "배경 지식과 목표를 입력하세요.")

    key = "plan:" + uuid.uuid5(uuid.NAMESPACE_OID, body.background.strip() + "\0" + body.goal.strip()).hex

    def work():
        plan = tasks.planner.create_study_graph(body.background, body.goal).model_dump()
        try:
            plan = tasks.name_cosmos(plan)
        except Exception:  # noqa: BLE001  이름 짓기 실패는 프로젝트 생성을 막지 않는다
            traceback.print_exc()
        if cancelled(key):  # 취소한 계획은 프로젝트로 남기지 않는다
            return {"cancelled": True}
        return {"id": store.new_project(plan)}

    return {"job": run_job(work, key)}  # 같은 요청을 다시 눌러도 프로젝트가 둘 생기지 않게


@app.post("/api/projects/{pid}/cosmos")
def make_cosmos(pid: str):
    """은하·행성 이름이 없는 기존 프로젝트에 이름을 붙인다."""
    plan = store.load_plan(pid)

    def work():
        named = tasks.name_cosmos(plan)
        by = {c["id"]: c for c in named["chapters"]}

        def merge(p):  # 이름만 최신 판에 넣는다(이름 짓는 동안 붙은 위성 등을 지우지 않게)
            p["galaxy"] = named.get("galaxy", p.get("galaxy"))
            for c in p["chapters"]:
                for k in ("planet", "motto"):
                    if k in by.get(c["id"], {}):
                        c[k] = by[c["id"]][k]
        store.update_json(store.project_dir(pid) / "plan.json", merge)
        return {"ok": True}

    return {"job": run_job(work)}


@app.get("/api/projects/{pid}")
def get_project(pid: str):
    return project_view(pid)


@app.delete("/api/projects/{pid}")
def delete_project(pid: str):
    try:
        store.delete_project(pid)
    except (FileNotFoundError, ValueError):
        raise HTTPException(404, "프로젝트 없음")
    return {"ok": True}


# ------------------------------------------------------------------ 새 관심사(위성 행성·갈래 항로)
MAX_EXTRAS = 12  # 한 은하에 붙일 수 있는 위성·갈래 행성 수. 지도가 한 화면에 들어오게


class Extra(BaseModel):
    parent: str
    topic: str
    kind: str = "satellite"  # satellite(개념 하나) | branch(몇 개 챕터)


@app.post("/api/projects/{pid}/extras")
def make_extra(pid: str, body: Extra):
    plan = store.load_plan(pid)
    parent = get_chapter(plan, body.parent)
    topic = body.topic.strip()[:300]
    if not topic or body.kind not in ("satellite", "branch"):
        raise HTTPException(400, "더 탐사할 주제를 적어 주세요.")
    if len(plan.get("extras", [])) >= MAX_EXTRAS:
        raise HTTPException(409, f"한 은하에는 위성·갈래 행성을 {MAX_EXTRAS}개까지 붙일 수 있어요. "
                                 "더 넓히려면 새 은하로 출발해 보세요.")
    progress = store.load_progress(pid)
    learned = [c["title"] for c in plan["chapters"] + plan.get("extras", [])
               if progress["chapters"].get(c["id"], {}).get("best_ratio", 0) >= store.PASS_RATIO]
    key = f"extra:{pid}:{body.kind}:{topic}"

    def work():
        new = tasks.design_extra(plan, parent, topic, body.kind, learned)
        if cancelled(key):
            return {"cancelled": True}

        def add(p):  # 만드는 동안 다른 위성이 붙었을 수 있어 잠금 안에서 최신 판에 붙인다
            extras = p.setdefault("extras", [])
            room = MAX_EXTRAS - len(extras)
            prev = None
            for c in new[:max(0, room)]:
                made.append(c)
                c.update(id="x" + uuid.uuid4().hex[:6], topic=topic, resources=[],
                         parent=body.parent if prev is None else None,
                         prerequisites=[prev] if prev else [])
                extras.append(c)
                prev = c["id"]
        made: list[dict] = []
        store.update_json(store.project_dir(pid) / "plan.json", add)
        return {"first": made[0]["id"] if made else None, "added": len(made)}

    return {"job": run_job(work, key)}  # 같은 주제를 두 번 눌러도 한 번만 만든다


@app.post("/api/projects/{pid}/next-goals")
def make_next_goals(pid: str):
    plan = store.load_plan(pid)
    return {"job": run_job(lambda: {"goals": tasks.next_goals(plan)}, f"next:{pid}")}


# ------------------------------------------------------------------ 강의
@app.post("/api/projects/{pid}/chapters/{cid}/lecture")
def make_lecture(pid: str, cid: str, force: bool = False):
    plan = store.load_plan(pid)
    chapter = get_chapter(plan, cid)
    jpath, hpath = lecture_files(pid, cid)

    def work():
        if hpath.exists() and not force:
            return {"cached": True}
        mistakes = store.mistake_stats(store.read_json(results_path(pid, cid), []))  # #6
        lec = tasks.generate_lecture(plan, chapter, learner_of(pid, plan, cid), mistakes).model_dump()
        if cancelled():
            return {"cancelled": True}
        with store.lock:  # JSON과 HTML이 같은 판이 되게 함께 쓴다
            store.write_json(jpath, lec)
            hpath.write_text(render(lec), encoding="utf-8")
        return {"cached": False}

    # 같은 챕터 강의를 이미 쓰고 있으면 그 작업을 이어서 기다린다(새로고침·재클릭 중복 방지)
    return {"job": run_job(work, f"lecture:{pid}:{cid}")}


@app.get("/api/projects/{pid}/chapters/{cid}/lecture.html")
def lecture_html(pid: str, cid: str):
    jpath, hpath = lecture_files(pid, cid)
    lec = store.read_json(jpath)
    if lec:  # 렌더링이 바뀌어도(수식 등) 예전 강의에 반영되게 매번 JSON에서 다시 그린다
        cp = store.load_progress(pid)["chapters"].get(cid, {})
        return HTMLResponse(render(lec, passed=cp.get("best_ratio", 0) >= store.PASS_RATIO), headers=NO_SCRIPT)
    if not hpath.exists():
        raise HTTPException(404)
    return FileResponse(hpath, media_type="text/html", headers=NO_SCRIPT)


# 강의는 LLM이 쓴 글이라 스크립트를 아예 못 돌게 한다(iframe 밖에서 직접 열어도)
NO_SCRIPT = {"Content-Security-Policy": "script-src 'none'; object-src 'none'; base-uri 'none'"}


# ------------------------------------------------------------------ 튜터
class Chat(BaseModel):
    message: str
    history: list[dict] = []


@app.post("/api/projects/{pid}/chapters/{cid}/chat")
def chat(pid: str, cid: str, body: Chat):
    plan = store.load_plan(pid)
    chapter = get_chapter(plan, cid)
    jpath, _ = lecture_files(pid, cid)
    lec = store.read_json(jpath)
    text = tasks.lecture_plain_text(lec) if lec else chapter["description"]

    def work():
        reply = tasks.tutor_reply(plan, chapter, text, body.history, body.message,
                                  learner_of(pid, plan, cid))
        return {"reply": reply, "view": math_to_html(reply)}  # reply는 대화 기록용 원문

    return {"job": run_job(work)}


# ------------------------------------------------------------------ 퀴즈
def quiz_path(pid: str, cid: str) -> Path:
    store._safe(cid)
    return store.project_dir(pid) / f"quiz_{cid}.json"


def sanitize(quiz: dict) -> dict:
    return {
        "id": quiz["id"],
        "multiple_choice": [{"question": q["question"], "choices": q["choices"],
                             "difficulty": q.get("difficulty"), "section": q.get("section", "")}
                            for q in quiz["multiple_choice"]],
        "short_answer": [{"question": q["question"], "section": q.get("section", "")}
                         for q in quiz["short_answer"]],
    }


@app.post("/api/projects/{pid}/chapters/{cid}/quiz")
def make_quiz(pid: str, cid: str):
    plan = store.load_plan(pid)
    chapter = get_chapter(plan, cid)
    jpath, _ = lecture_files(pid, cid)
    lec = store.read_json(jpath)
    text = tasks.lecture_plain_text(lec) if lec else chapter["description"]
    progress = store.load_progress(pid)
    cp = store.chapter_progress(progress, cid)
    prev = [q for a in cp["attempts"] for q in a.get("questions", [])]

    learner = store.learner_profile(plan, cp)

    def work():
        q, verify = tasks.generate_quiz(plan, chapter, text, cp["weaknesses"], prev, learner)
        quiz = q.model_dump()
        quiz["id"] = uuid.uuid4().hex[:8]
        quiz["verify"] = verify  # #2 검증 기록 (#8 측정용)
        if cancelled():  # 시간 초과 뒤 다시 만든 퀴즈를 늦게 끝난 옛 작업이 덮지 않게
            return {"cancelled": True}
        store.write_json(quiz_path(pid, cid), quiz)
        return sanitize(quiz)

    return {"job": run_job(work, f"quiz:{pid}:{cid}")}


@app.get("/api/projects/{pid}/chapters/{cid}/quiz")
def current_quiz(pid: str, cid: str):
    """아직 채점 전인 퀴즈만 이어 풀 수 있다."""
    q = store.read_json(quiz_path(pid, cid))
    return sanitize(q) if q and not q.get("graded") else None


def numbered(result: dict) -> dict:
    """LLM에 넘길 채점 결과. 0부터 센 index 대신 화면과 같은 1부터 문항 번호(주관식은 객관식 뒤로 이어짐)."""
    n = len(result["mcq"])

    def renum(r: dict, no: int) -> dict:
        return {**{k: v for k, v in r.items() if k != "index"}, "문항_번호": no}
    return {**result, "mcq": [renum(r, r["index"] + 1) for r in result["mcq"]],
            "short": [renum(r, n + r["index"] + 1) for r in result["short"]]}


class Submission(BaseModel):
    quiz_id: str
    mcq: list[int | None]
    short: list[str]


@app.post("/api/projects/{pid}/chapters/{cid}/grade")
def grade(pid: str, cid: str, body: Submission):
    plan = store.load_plan(pid)
    chapter = get_chapter(plan, cid)
    quiz = store.read_json(quiz_path(pid, cid))
    if not quiz or quiz["id"] != body.quiz_id:
        raise HTTPException(409, "현재 퀴즈와 일치하지 않습니다. 새로 생성하세요.")
    if quiz.get("graded"):  # 정답을 본 뒤 같은 문항으로 다시 내는 것을 막는다
        raise HTTPException(409, "이미 채점한 검토입니다. 새 검토를 받아 주세요.")

    def work():
        mcq = []
        for i, q in enumerate(quiz["multiple_choice"]):
            chosen = body.mcq[i] if i < len(body.mcq) else None
            if chosen is not None and not 0 <= chosen < len(q["choices"]):
                chosen = None  # 범위 밖 번호는 무응답으로(기록을 읽다 IndexError 나지 않게)
            mcq.append({
                "index": i, "question": q["question"], "choices": q["choices"],
                "chosen": chosen, "answer_index": q["answer_index"],
                "correct": chosen == q["answer_index"],
                "explanation": q["explanation"], "concept": q["concept"],
            })
        grades = tasks.grade_short(quiz, body.short)
        short = []
        for g, q in zip(grades, quiz["short_answer"]):
            short.append({
                "index": g["index"], "question": q["question"],
                "student_answer": body.short[g["index"]] if g["index"] < len(body.short) else "",
                "model_answer": q["model_answer"], "score": g["score"],
                "comment": g["comment"], "concept": q["concept"],
            })
        score = sum(r["correct"] for r in mcq) + sum(r["score"] for r in short)
        max_score = len(mcq) + len(short) * tasks.SHORT_MAX
        result = {"mcq": mcq, "short": short, "score": score, "max_score": max_score}
        fb = tasks.analyze_weakness(chapter, numbered(result)).model_dump()
        ratio = score / max_score
        result.update(feedback=fb, ratio=ratio, passed=ratio >= store.PASS_RATIO)

        items = ([(r["concept"], r["correct"]) for r in mcq]
                 + [(r["concept"], r["score"] == tasks.SHORT_MAX) for r in short])

        def record(progress):  # 잠금 안에서 진도를 고친다(동시 채점 때 한쪽 기록이 사라지지 않게)
            cp = store.chapter_progress(progress, cid)
            cp["attempts"].append({
                "quiz_id": quiz["id"], "score": score, "max_score": max_score, "ratio": ratio,
                "time": time.time(), "questions": [q["question"] for q in mcq + short],
                "weaknesses": fb["weaknesses"],
            })
            cp["best_ratio"] = max(cp["best_ratio"], ratio)
            store.update_mastery(cp, items, fb["weaknesses"])  # #4 개념별 숙달·약점 누적

        # 퀴즈 잠금·진도·시험 기록을 한 잠금 안에서: 이미 잠긴 퀴즈면(시간 초과 뒤 재채점 등) 두 번 세지 않는다
        entry = {"id": uuid.uuid4().hex[:8], "quiz_id": quiz["id"], "time": time.time(), **result}
        with store.lock:
            cur = store.read_json(quiz_path(pid, cid))
            if cancelled() or not cur or cur["id"] != quiz["id"] or cur.get("graded"):
                raise RuntimeError("이미 채점했거나 바뀐 검토입니다. 기록을 확인해 주세요.")
            cur["graded"] = True  # 채점한 퀴즈는 잠근다. 재응시는 새 문항으로만
            store.write_json(quiz_path(pid, cid), cur)
            progress = store.update_progress(pid, record)
            store.update_json(results_path(pid, cid), lambda h: h.append(entry), [])
        attempt = len(progress["chapters"][cid]["attempts"])

        # #3 통과 못 하면 보충 강의를 뒤에서 따로 만든다(채점 응답은 바로 돌려줌)
        if not result["passed"] and fb["weaknesses"]:
            wrong = ([r for r in mcq if not r["correct"]]
                     + [r for r in short if r["score"] < tasks.SHORT_MAX])
            result["supplement_job"] = run_job(
                lambda: make_supplements(pid, plan, chapter, fb["weaknesses"], wrong, attempt))
        return result

    return {"job": run_job(work, f"grade:{pid}:{cid}:{quiz['id']}")}  # 두 번 눌러도 한 번만 채점


MAX_SUPPLEMENTS = 6


def make_supplements(pid: str, plan: dict, chapter: dict, weaknesses: list[dict],
                     wrong: list[dict], attempt: int) -> dict:
    """약점마다 보충 섹션을 써서 강의 맨 위에 붙인다. 같은 개념이면 새 것으로 바꾼다."""
    cid = chapter["id"]
    jpath, hpath = lecture_files(pid, cid)
    if not store.read_json(jpath):
        return {"skipped": "강의 없음"}
    learner = learner_of(pid, plan, cid)
    mistakes = store.mistake_stats(store.read_json(results_path(pid, cid), []))
    new = []
    for w in weaknesses[:MAX_SUPPLEMENTS]:  # 약점마다, 그 개념에서 틀린 문항만 넘긴다(없으면 전체)
        mine = [r for r in wrong if r["concept"] == w["concept"]] or wrong
        s = tasks.write_supplement(plan, chapter, learner, w, mine, mistakes)
        if s["body_markdown"]:
            new.append({**s, "attempt": attempt, "time": time.time()})
    done = {s["concept"] for s in new}

    def attach(lec):  # 쓰는 동안 강의가 다시 만들어졌을 수 있어 잠금 안에서 최신 판에 붙인다
        if lec is None:
            return
        lec["supplements"] = (new + [s for s in lec.get("supplements", [])
                                     if s["concept"] not in done])[:MAX_SUPPLEMENTS]
        hpath.write_text(render(lec), encoding="utf-8")

    with store.lock:
        if store.read_json(jpath) is None:
            return {"skipped": "강의가 지워짐"}
        store.update_json(jpath, attach)
    return {"added": len(new)}


def results_path(pid: str, cid: str) -> Path:
    store._safe(cid)
    return store.project_dir(pid) / f"results_{cid}.json"


@app.get("/api/projects/{pid}/chapters/{cid}/results")
def quiz_results(pid: str, cid: str):
    """이 챕터의 시험 기록 (최신순)."""
    return list(reversed(store.read_json(results_path(pid, cid), [])))


# ------------------------------------------------------------------ 정적 파일
app.mount("/vendor/vis", StaticFiles(directory=ROOT / "node_modules/vis-network/standalone/umd"))
app.mount("/vendor/marked", StaticFiles(directory=ROOT / "node_modules/marked/lib"))
app.mount("/vendor/purify", StaticFiles(directory=ROOT / "node_modules/dompurify/dist"))
app.mount("/", StaticFiles(directory=ROOT / "renderer", html=True))


def main():
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=int(os.getenv("PORT", "8765")), log_level="warning")


if __name__ == "__main__":
    main()
