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


def test_delete_project():
    pid = store.new_project({"chapters": []})
    store.delete_project(pid)
    assert not store.project_dir(pid).exists()
    for bad in (pid, "../x"):  # 없는 프로젝트·잘못된 ID는 거부
        try:
            store.delete_project(bad)
            raise AssertionError(bad)
        except (FileNotFoundError, ValueError):
            pass


def test_math_and_images():
    from backend.lecture_html import _md
    from backend.llm_tasks import keep_known_images
    out = _md("집합 \\[ \\mathcal{C}=\\{\\text{a},\\text{b}\\} \\] 크기 \\(3 \\times 3\\) `x\\(y\\)`")
    assert "\\{" in out or "<math" in out        # 백슬래시가 지워지지 않음
    assert "MATHPH" not in out and "<code>x\\(y\\)</code>" in out  # 코드 안은 그대로
    body = "![a](https://ok/1.png)\n![b](https://fake/2.png)"
    assert keep_known_images(body, {"https://ok/1.png"}) == "![a](https://ok/1.png)\n"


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
        from backend.llm_tasks import MCQ, Solved, keep_verified, spread_by_difficulty
    except Exception as e:  # noqa: BLE001  의존 패키지가 없으면 건너뜀
        print("skip keep_verified:", type(e).__name__)
        return

    def q(a, choices=("aa", "bb", "cc", "dd"), sec="s1", d=1):
        return MCQ(question=f"q{a}{sec}{len(choices[a])}", choices=list(choices), answer_index=a,
                   explanation="", concept="c", section=sec, difficulty=d)

    def ok(i, a, **kw):
        return Solved(index=i, answer_index=a, ambiguous=False,
                      obvious=kw.get("obvious", False), off_scope=kw.get("off_scope", False))
    long_right = ("짧은 오답", "다른 오답", "또 오답", "정답은 이렇게 아주 길고 자세하게 설명되어 있어서 바로 티가 납니다")
    mcqs = [q(0), q(1), q(2), q(0, sec="밖"), q(3, long_right), q(1), q(2)]
    kept, st = keep_verified(mcqs, [ok(0, 0), ok(1, 3), ok(3, 0), ok(4, 3), ok(5, 1, obvious=True),
                                    ok(6, 2, off_scope=True)], {"s1"})
    assert [k.question for k in kept] == [mcqs[0].question]
    assert st == {"asked": 7, "kept": 1, "mismatch": 1, "ambiguous": 1, "obvious": 2, "off_scope": 2}
    pool = [q(0, d=d) for d in (9, 1, 5, 3, 7, 2, 8, 4, 10, 6, 1, 10)]
    got = [x.difficulty for x in spread_by_difficulty(pool, 10)]
    assert got == sorted(got) and got[0] == 1 and got[-1] == 10 and len(got) == 10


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
