"""Electron 앱이 호출하는 로컬 API 서버 (127.0.0.1 전용)."""
import os
import threading
import time
import traceback
import uuid
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import llm_tasks as tasks
from . import store
from .lecture_html import math_to_html, render

ROOT = Path(__file__).resolve().parent.parent
app = FastAPI()

# ------------------------------------------------------------------ 백그라운드 작업
JOBS: dict[str, dict] = {}


def run_job(fn) -> str:
    jid = uuid.uuid4().hex
    JOBS[jid] = {"status": "running", "started": time.time()}

    def work():
        try:
            JOBS[jid].update(status="done", result=fn())
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            JOBS[jid].update(status="error", error=f"{type(e).__name__}: {e}")

    threading.Thread(target=work, daemon=True).start()
    return jid


@app.get("/api/jobs/{jid}")
def job(jid: str):
    j = JOBS.get(jid)
    if not j:
        raise HTTPException(404)
    return j


# ------------------------------------------------------------------ 헬퍼
def get_chapter(plan: dict, cid: str) -> dict:
    for c in plan["chapters"]:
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
    chapters = []
    for c in plan["chapters"]:
        p = progress["chapters"].get(c["id"], {})
        chapters.append({
            **c,
            "status": status[c["id"]],
            "best_ratio": p.get("best_ratio", 0),
            "attempts": len(p.get("attempts", [])),
            "has_lecture": (store.project_dir(pid) / f'lecture_{c["id"]}.html').exists(),
        })
    return {"id": pid, "plan": {**plan, "chapters": chapters},
            "pass_ratio": store.PASS_RATIO}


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

    def work():
        plan = tasks.planner.create_study_graph(body.background, body.goal).model_dump()
        try:
            plan = tasks.name_cosmos(plan)
        except Exception:  # noqa: BLE001  이름 짓기 실패는 프로젝트 생성을 막지 않는다
            traceback.print_exc()
        return {"id": store.new_project(plan)}

    return {"job": run_job(work)}


@app.post("/api/projects/{pid}/cosmos")
def make_cosmos(pid: str):
    """은하·행성 이름이 없는 기존 프로젝트에 이름을 붙인다."""
    plan = store.load_plan(pid)

    def work():
        store.write_json(store.project_dir(pid) / "plan.json", tasks.name_cosmos(plan))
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
        with store.lock:  # JSON과 HTML이 같은 판이 되게 함께 쓴다
            store.write_json(jpath, lec)
            hpath.write_text(render(lec), encoding="utf-8")
        return {"cached": False}

    return {"job": run_job(work)}


@app.get("/api/projects/{pid}/chapters/{cid}/lecture.html")
def lecture_html(pid: str, cid: str):
    jpath, hpath = lecture_files(pid, cid)
    lec = store.read_json(jpath)
    if lec:  # 렌더링이 바뀌어도(수식 등) 예전 강의에 반영되게 매번 JSON에서 다시 그린다
        return HTMLResponse(render(lec))
    if not hpath.exists():
        raise HTTPException(404)
    return FileResponse(hpath, media_type="text/html")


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
                             "difficulty": q.get("difficulty")}
                            for q in quiz["multiple_choice"]],
        "short_answer": [{"question": q["question"]} for q in quiz["short_answer"]],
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
        store.write_json(quiz_path(pid, cid), quiz)
        return sanitize(quiz)

    return {"job": run_job(work)}


@app.get("/api/projects/{pid}/chapters/{cid}/quiz")
def current_quiz(pid: str, cid: str):
    q = store.read_json(quiz_path(pid, cid))
    return sanitize(q) if q else None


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

    def work():
        mcq = []
        for i, q in enumerate(quiz["multiple_choice"]):
            chosen = body.mcq[i] if i < len(body.mcq) else None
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
        fb = tasks.analyze_weakness(chapter, result).model_dump()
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

        progress = store.update_progress(pid, record)
        attempt = len(progress["chapters"][cid]["attempts"])

        # 시험 기록: 채점 결과 전체(문항·내 답·해설·피드백)를 시도마다 남긴다
        entry = {"id": uuid.uuid4().hex[:8], "quiz_id": quiz["id"], "time": time.time(), **result}
        store.update_json(results_path(pid, cid), lambda h: h.append(entry), [])

        # #3 통과 못 하면 보충 강의를 뒤에서 따로 만든다(채점 응답은 바로 돌려줌)
        if not result["passed"] and fb["weaknesses"]:
            wrong = ([r for r in mcq if not r["correct"]]
                     + [r for r in short if r["score"] < tasks.SHORT_MAX])
            result["supplement_job"] = run_job(
                lambda: make_supplements(pid, plan, chapter, fb["weaknesses"], wrong, attempt))
        return result

    return {"job": run_job(work)}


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
    for w in weaknesses[:3]:
        s = tasks.write_supplement(plan, chapter, learner, w, wrong, mistakes)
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
