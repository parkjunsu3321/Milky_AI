"""프로젝트 저장소: data/projects/<id>/ 아래에 JSON 파일로 저장한다."""
import json
import os
import re
import shutil
import threading
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.getenv("STUDY_DATA_DIR", ROOT / "data"))
PROJECTS = DATA_DIR / "projects"
PROJECTS.mkdir(parents=True, exist_ok=True)

PASS_RATIO = 0.7
# 읽고-고치고-저장을 한 덩어리로 묶는 잠금. 같은 스레드가 다시 잡을 수 있어야 해서 RLock.
# ponytail: 프로세스 하나(로컬 서버) 안에서만 막는다. 서버를 여러 개 띄우면 파일 잠금이나 DB가 필요.
lock = threading.RLock()
_lock = lock
_ID_RE = re.compile(r"^[A-Za-z0-9_\-]+$")


def _safe(name: str) -> str:
    if not _ID_RE.match(name):
        raise ValueError("잘못된 ID")
    return name


def project_dir(pid: str) -> Path:
    return PROJECTS / _safe(pid)


def new_project(plan: dict) -> str:
    pid = uuid.uuid4().hex[:10]
    d = project_dir(pid)
    d.mkdir(parents=True)
    write_json(d / "plan.json", plan)
    write_json(d / "progress.json", {"chapters": {}})
    return pid


def delete_project(pid: str) -> None:
    d = project_dir(pid)
    if not (d / "plan.json").exists():
        raise FileNotFoundError(pid)
    with _lock:  # 저장 중인 파일과 겹치지 않게
        shutil.rmtree(d)


def read_json(path: Path, default=None):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, data):
    with _lock:
        tmp = path.with_suffix(f"{path.suffix}.{os.getpid()}.tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(path)


def update_json(path: Path, fn, default=None):
    """잠금 안에서 읽고 fn(data)로 고친 뒤 저장한다. fn이 값을 돌려주면 그것을 저장한다."""
    with _lock:
        data = read_json(path, default)
        out = fn(data)
        data = data if out is None else out
        write_json(path, data)
        return data


def update_progress(pid: str, fn) -> dict:
    return update_json(project_dir(pid) / "progress.json", fn, {"chapters": {}})


def load_plan(pid: str) -> dict:
    plan = read_json(project_dir(pid) / "plan.json")
    if plan is None:
        raise FileNotFoundError(pid)
    return plan


def load_progress(pid: str) -> dict:
    return read_json(project_dir(pid) / "progress.json", {"chapters": {}})


def chapter_progress(progress: dict, cid: str) -> dict:
    return progress["chapters"].setdefault(
        _safe(cid), {"best_ratio": 0.0, "attempts": [], "weaknesses": []}
    )


MAX_WEAK = 8  # 누적 약점 최대 개수(최근 것 우선)


def update_mastery(cp: dict, items: list[tuple[str, bool]], new_weak: list[dict]) -> None:
    """채점 결과를 개념별 숙달 기록에 쌓고 약점을 누적한다 (docs/논문_근거_수정계획.md 4번).

    items: (개념, 맞았나) 목록. 이번 퀴즈에서 모두 맞힌 개념의 약점은 지우고,
    새 약점은 같은 개념이면 덮어쓰고 아니면 앞에 붙인다.
    """
    m = cp.setdefault("mastery", {})
    seen: dict[str, bool] = {}
    for concept, ok in items:
        s = m.setdefault(concept, {"right": 0, "wrong": 0, "last": None})
        s["right" if ok else "wrong"] += 1
        seen[concept] = seen.get(concept, True) and ok
    for c, ok in seen.items():
        m[c]["last"] = ok
    cleared = {c for c, ok in seen.items() if ok}
    fresh = {w["concept"] for w in new_weak}
    kept = [w for w in cp.get("weaknesses", []) if w["concept"] not in cleared | fresh]
    cp["weaknesses"] = (new_weak + kept)[:MAX_WEAK]


def mastery_summary(cp: dict) -> list[dict]:
    """프롬프트에 넣을 개념별 숙달 요약 (정답률 낮은 순)."""
    rows = [
        {"개념": c, "정답률": round(s["right"] / max(1, s["right"] + s["wrong"]), 2),
         "푼_횟수": s["right"] + s["wrong"], "최근": "맞음" if s["last"] else "틀림"}
        for c, s in cp.get("mastery", {}).items()
    ]
    return sorted(rows, key=lambda r: r["정답률"])[:15]


def mistake_stats(history: list[dict], top: int = 8) -> list[dict]:
    """시험 기록에서 개념별 실제 오답률과 대표 오답을 뽑는다 (6번 · EduPlanner Alg. 3의 실수 DB)."""
    by: dict[str, dict] = {}
    for h in history:
        for r in h.get("mcq", []):
            s = by.setdefault(r["concept"], {"total": 0, "wrong": 0, "examples": []})
            s["total"] += 1
            if not r["correct"]:
                s["wrong"] += 1
                if r.get("chosen") in range(len(r["choices"])) and len(s["examples"]) < 2:
                    s["examples"].append({"문제": r["question"], "고른_오답": r["choices"][r["chosen"]],
                                          "정답": r["choices"][r["answer_index"]]})
    rows = [{"개념": c, "오답률": round(s["wrong"] / s["total"], 2), "푼_횟수": s["total"],
             "대표_오답": s["examples"]} for c, s in by.items() if s["wrong"]]
    return sorted(rows, key=lambda r: -r["오답률"])[:top]


def learner_profile(plan: dict, cp: dict | None) -> dict:
    """강의·퀴즈·튜터에 넘길 학습자 상태 (5번 역량 + 4번 숙달·약점)."""
    return {
        "배경": plan["background"],
        "역량_수준": plan.get("skills", []),
        "개념_숙달": mastery_summary(cp or {}),
        "누적_약점": [w["concept"] for w in (cp or {}).get("weaknesses", [])],
    }


def chapter_status(plan: dict, progress: dict) -> dict[str, str]:
    """locked / available / in_progress / completed"""
    done = {
        cid for cid, p in progress["chapters"].items()
        if p.get("best_ratio", 0) >= PASS_RATIO
    }
    status = {}
    for ch in plan["chapters"]:
        cid = ch["id"]
        if cid in done:
            status[cid] = "completed"
        elif all(pre in done for pre in ch["prerequisites"]):
            started = progress["chapters"].get(cid, {}).get("attempts")
            status[cid] = "in_progress" if started else "available"
        else:
            status[cid] = "locked"
    return status


def extra_status(progress: dict, cid: str) -> str:
    """위성·갈래 행성은 자유 탐사라 잠기지 않는다. 본 항로 진도(chapter_status)와 따로 센다."""
    p = progress["chapters"].get(cid, {})
    if p.get("best_ratio", 0) >= PASS_RATIO:
        return "completed"
    return "in_progress" if p.get("attempts") else "available"


def list_projects() -> list[dict]:
    out = []
    for d in sorted(PROJECTS.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True):
        plan = read_json(d / "plan.json")
        if not plan:
            continue
        progress = read_json(d / "progress.json", {"chapters": {}})
        st = chapter_status(plan, progress)
        chs = plan["chapters"]
        name = lambda c: {"planet": c.get("planet") or c["title"], "title": c["title"]}  # noqa: E731
        # 목적지 = 다른 행성의 선행이 아닌 마지막 행성, 현재 위치 = 탐사 중 > 착륙 가능 순 첫 행성
        pre = {p for c in chs for p in c["prerequisites"]}
        dest = [c for c in chs if c["id"] not in pre][-1]
        cur = next((c for s in ("in_progress", "available") for c in chs if st[c["id"]] == s), None)
        out.append({
            "destination": name(dest),
            "current": cur and {**name(cur), "status": st[cur["id"]]},
            "id": d.name,
            "title": plan["title"],
            "galaxy": plan.get("galaxy"),
            "goal": plan["goal"],
            "chapters": len(plan["chapters"]),
            "completed": sum(1 for s in st.values() if s == "completed"),
        })
    return out
