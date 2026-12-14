"""프로젝트 저장소: data/projects/<id>/ 아래에 JSON 파일로 저장한다."""
import json
import os
import re
import threading
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.getenv("STUDY_DATA_DIR", ROOT / "data"))
PROJECTS = DATA_DIR / "projects"
PROJECTS.mkdir(parents=True, exist_ok=True)

PASS_RATIO = 0.7
_lock = threading.Lock()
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


def read_json(path: Path, default=None):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, data):
    with _lock:
        tmp = path.with_suffix(path.suffix + ".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(path)


def load_plan(pid: str) -> dict:
    plan = read_json(project_dir(pid) / "plan.json")
    if plan is None:
        raise FileNotFoundError(pid)
    return plan


def load_progress(pid: str) -> dict:
    return read_json(project_dir(pid) / "progress.json", {"chapters": {}})


def save_progress(pid: str, progress: dict):
    write_json(project_dir(pid) / "progress.json", progress)


def chapter_progress(progress: dict, cid: str) -> dict:
    return progress["chapters"].setdefault(
        _safe(cid), {"best_ratio": 0.0, "attempts": [], "weaknesses": []}
    )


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
