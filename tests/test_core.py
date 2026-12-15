"""LLM 없이 도는 검사: python tests/test_core.py"""
import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
TMP = Path(tempfile.mkdtemp())
os.environ["STUDY_DATA_DIR"] = str(TMP)
os.environ.setdefault("OPENAI_API_KEY", "test")  # 모듈 로드용(호출은 안 함)
os.environ.setdefault("TAVILY_API_KEY", "test")

from backend import store  # noqa: E402
from backend.lecture_html import render  # noqa: E402


def test_mastery():
    cp = {"weaknesses": [{"concept": "A"}, {"concept": "B"}]}
    store.update_mastery(cp, [("A", True), ("A", True), ("C", False)], [{"concept": "C"}])
    assert [w["concept"] for w in cp["weaknesses"]] == ["C", "B"]  # A는 다 맞혀 지워짐
    assert cp["mastery"]["A"] == {"right": 2, "wrong": 0, "last": True}
    assert cp["mastery"]["C"]["last"] is False
    store.update_mastery(cp, [], [{"concept": f"N{i}"} for i in range(10)])
    assert len(cp["weaknesses"]) == store.MAX_WEAK
    assert store.mastery_summary(cp)[0]["개념"] == "C"  # 정답률 낮은 순


def test_mistake_stats():
    def r(c, ok, chosen=1):
        return {"concept": c, "correct": ok, "chosen": chosen, "answer_index": 0,
                "question": "q", "choices": ["정답", "오답", "x", "y"]}
    hist = [{"mcq": [r("A", False), r("A", True), r("B", False), r("B", False), r("C", True)]}]
    rows = store.mistake_stats(hist)
    assert [x["개념"] for x in rows] == ["B", "A"]  # C는 오답 없음
    assert rows[0]["오답률"] == 1.0 and rows[1]["대표_오답"][0]["고른_오답"] == "오답"


def test_render_supplements():
    lec = {"title": "T", "overview": "O", "sections": [{"title": "S", "body_markdown": "b"}],
           "key_takeaways": [], "references": [],
           "supplements": [{"title": "보충: A", "body_markdown": "**x**"}]}
    html = render(lec)
    assert html.index("보충: A") < html.index("1. S")


def test_keep_verified():
    try:
        from backend.llm_tasks import MCQ, Solved, keep_verified
    except Exception as e:  # noqa: BLE001  의존 패키지가 없으면 건너뜀
        print("skip keep_verified:", type(e).__name__)
        return
    q = lambda a: MCQ(question=f"q{a}", choices=list("abcd"), answer_index=a,  # noqa: E731
                      explanation="", concept="c")
    mcqs = [q(0), q(1), q(2)]
    kept, st = keep_verified(mcqs, [Solved(index=0, answer_index=0, ambiguous=False),
                                    Solved(index=1, answer_index=3, ambiguous=False)])
    assert [k.question for k in kept] == ["q0"]
    assert st == {"asked": 3, "kept": 1, "mismatch": 1, "ambiguous": 1}


def test_concurrent_progress():
    """동시에 채점 기록을 남겨도 하나도 사라지지 않는다."""
    import threading
    import time
    pid = "p_lock"
    store.project_dir(pid).mkdir(parents=True, exist_ok=True)

    def add(i):
        def fn(p):
            cp = store.chapter_progress(p, "c1")
            time.sleep(0.005)  # 읽기와 쓰기 사이를 벌려 경쟁을 일부러 만든다
            cp["attempts"].append(i)
        store.update_progress(pid, fn)

    ts = [threading.Thread(target=add, args=(i,)) for i in range(20)]
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    assert sorted(store.load_progress(pid)["chapters"]["c1"]["attempts"]) == list(range(20))


def test_eval_report():
    import eval_report
    md = eval_report.report(TMP)
    assert "강의 품질" in md and "_기록 없음_" in md


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
