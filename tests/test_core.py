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
                      obvious=kw.get("obvious", False), off_scope=kw.get("off_scope", False),
                      difficulty=kw.get("d", 4))
    long_right = ("짧은 오답", "다른 오답", "또 오답", "정답은 이렇게 아주 길고 자세하게 설명되어 있어서 바로 티가 납니다")
    mcqs = [q(0), q(1), q(2), q(0, sec="밖"), q(3, long_right), q(1), q(2)]
    kept, st = keep_verified(mcqs, [ok(0, 0), ok(1, 3), ok(3, 0), ok(4, 3), ok(5, 1, obvious=True),
                                    ok(6, 2, off_scope=True)], {"s1"})
    assert [k.question for k in kept] == [mcqs[0].question]
    assert kept[0].difficulty == 4  # 난이도는 검증자가 매긴 값으로 바뀐다
    assert st == {"asked": 7, "kept": 1, "mismatch": 1, "ambiguous": 1, "obvious": 2, "off_scope": 2}
    pool = [q(0, d=d) for d in (9, 1, 5, 3, 7, 2, 8, 4, 10, 6, 1, 10)]
    got = [x.difficulty for x in spread_by_difficulty(pool, 10)]
    assert got == sorted(got) and got[0] == 1 and got[-1] == 10 and len(got) == 10


def test_quiz_helpers():
    try:
        from backend import llm_tasks as t
    except Exception as e:  # noqa: BLE001
        print("skip quiz_helpers:", type(e).__name__)
        return
    # 유사 문항: 표현만 다른 것은 걸러지고, 코드만 다른 것은 남는다
    assert t.near_duplicate("내적 점수가 음수로 나왔다. 해석은?", "내적 점수 중 하나가 음수로 나왔다. 가장 타당한 해석은?")
    assert not t.near_duplicate('df.groupby("부서")["매출"].sum()의 결과는?', 'df.groupby("부서")["매출"].mean()의 결과는?')
    # 코드를 가리키는데 코드가 없는 문항은 풀 수 없다
    assert t.missing_code("8. 다음 프로그램의 출력은 무엇인가?")
    assert not t.missing_code("다음 코드의 출력은?\n```python\nprint(1)\n```")
    assert not t.missing_code("정렬 여부는 제약인가 조건인가?")
    # 섹션별 배분: 적게 가진 섹션부터, 고르게
    assert t.allocate(7, [0, 0, 0]) == [3, 2, 2] and t.allocate(3, [2, 0, 1]) == [0, 2, 1]
    assert t.balanced([[1, 2, 3], [4], [5, 6]], 4) == [1, 4, 5, 2]
    # 강의 텍스트를 섹션으로: 같은 제목은 합치고, 퀴즈는 목차 섹션마다(강의 뒷부분 포함)
    text = t.lecture_plain_text({"title": "T", "overview": "O", "sections": [
        {"title": "A", "body_markdown": "a1"}, {"title": "B", "body_markdown": "b" * 50},
        {"title": "A", "body_markdown": "a2"}]})
    head, parts = t.split_lecture(text)
    assert head == "T\n\nO" and parts == [("A", "a1\n\na2"), ("B", "b" * 50)]
    ch = {"title": "C", "sections": [{"title": "A", "learning_objectives": ["x"]}, {"title": "B"}]}
    assert [s["title"] for s in t.quiz_sections(ch, text)] == ["A", "B"]
    parts = [("조건 필터링", "가" * 20), ("인과 마스크", "마스크는 softmax 전에" + "나" * 20), ("정리", "다" * 20)]
    got = t.pick_sections(parts, "마스크를 왜 softmax 전에 적용해요?", 50)
    assert [s for s, _ in got] == ["인과 마스크"]  # 질문 관련 섹션부터 예산만큼


def test_polish_applies_fixes():
    try:
        from backend import llm_tasks as t
    except Exception as e:  # noqa: BLE001
        print("skip polish:", type(e).__name__)
        return
    def sc(v, acc, dis):
        return t.SectionScore(clarity=v, integrity=v, depth=v, practicality=v, pertinence=v, accuracy=acc,
                              advantages=[], disadvantages=dis)
    scores = iter([sc(9, 9, ["정답 없음"]), sc(9, 9, ["사소함"])])
    w, e = t._write, t._evaluate
    t._write = lambda p, c, r: "v2" if p.get("고칠_점") else "v1"
    t._evaluate = lambda p, b: next(scores)
    try:
        body, q = t._polish({}, "", 100, "")
        assert body == "v2" and len(q["rounds"]) == 2  # 통과해도 고칠 점은 한 번 반영
        scores = iter([sc(9, 5, ["틀림: R → O"]), sc(9, 9, [])])  # 정확성 미달은 평균이 높아도 불합격
        body, q = t._polish({}, "", 100, "")
        assert body == "v2" and q["rounds"] == [8.33, 9.0]
    finally:
        t._write, t._evaluate = w, e


def test_fixed_sections():
    try:
        from backend.llm_tasks import LectureSection, fixed_sections
    except Exception as e:  # noqa: BLE001
        print("skip fixed_sections:", type(e).__name__)
        return
    drafts = [LectureSection(title=x, body_markdown=x + "본문") for x in ("가", "나", "가", "나", "다")]
    out = fixed_sections(drafts, [{"title": "가"}, {"title": "나"}])  # 목차 2개 → 섹션 2개
    assert [(s.title, s.body_markdown) for s in out] == [("가", "가본문"), ("나", "나본문")]
    assert fixed_sections(drafts[:1], [{"title": "1. 없음"}, {"title": "둘"}])[1].body_markdown == ""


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


def test_lecture_title_and_answer():
    from backend.lecture_html import drop_dup_title
    assert drop_dup_title("## 1. 문자열과 기본 메서드\n본문", "문자열과 기본 메서드") == "본문"
    assert drop_dup_title("### 왜 필요한가\n본문", "문자열") .startswith("###")  # 다른 제목은 둔다
    lec = {"title": "T", "overview": "O", "key_takeaways": ["`strip()` 사용"], "references": [],
           "sections": [{"title": "S", "body_markdown": "### 확인 질문\n1. q\n\n### 정답\n1. a"}],
           "supplements": [{"title": "보충: A", "body_markdown": "x"}]}
    out = render(lec)
    assert '<summary>정답 보기</summary>' in out and "<code>strip()</code>" in out
    assert "<details" not in out.split("보충: A")[0]  # 통과 전 보충은 펼쳐 둔다
    assert "복습용" in render(lec, passed=True)


def _server():
    try:
        from backend import server
        return server
    except Exception as e:  # noqa: BLE001  의존 패키지가 없으면 건너뜀
        print("skip server:", type(e).__name__)


def test_job_reuse():
    import threading
    server = _server()
    if not server:
        return
    gate = threading.Event()
    a = server.run_job(gate.wait, "k1")
    assert server.run_job(gate.wait, "k1") == a  # 같은 요청은 같은 작업을 이어서 기다린다
    assert server.run_job(gate.wait, "k2") != a
    server.cancel_job(a)
    assert server.cancelled("k1") and server.run_job(gate.wait, "k1") == a and not server.cancelled("k1")
    gate.set()
    # 작업 스레드 안에서는 자기 작업만 본다: 취소된 옛 작업이 같은 key의 새 작업 결과를 버리게 하지 않는다
    seen = []
    done = threading.Event()
    b = server.run_job(lambda: (seen.append(server.cancelled()), done.set()), "k3")
    done.wait(2)
    assert seen == [False] and b


def test_review_fixes():
    from backend import llm_tasks as t
    import main
    assert not t._public("http://127.0.0.1:8765/api/projects") and not t._public("file:///etc/passwd")
    # 범위 밖 답 번호가 기록에 있어도 오답 통계가 깨지지 않는다
    h = [{"mcq": [{"concept": "c", "correct": False, "chosen": 9, "question": "q", "choices": ["a", "b"], "answer_index": 0}]}]
    assert store.mistake_stats(h)[0]["대표_오답"] == []
    plan = main.StudyGraph.model_construct(chapters=[type("C", (), {"id": "챕터1", "prerequisites": []})()])
    try:
        main.validate_graph(plan)
        raise AssertionError("저장소가 못 받는 챕터 ID를 통과시킴")
    except ValueError as e:
        assert "챕터 ID" in str(e)


def test_grade_lock_and_numbering():
    from fastapi import HTTPException
    server = _server()
    if not server:
        return
    r = server.numbered({"mcq": [{"index": 0}, {"index": 7}], "short": [{"index": 1}], "score": 1})
    assert [m["문항_번호"] for m in r["mcq"]] == [1, 8] and r["short"][0]["문항_번호"] == 4
    assert "index" not in r["mcq"][0]
    pid = store.new_project({"chapters": [{"id": "c1", "title": "t"}]})
    store.write_json(server.quiz_path(pid, "c1"), {"id": "q1", "graded": True,
                                                   "multiple_choice": [], "short_answer": []})
    assert server.current_quiz(pid, "c1") is None  # 채점한 퀴즈는 이어 하기 없음
    try:
        server.grade(pid, "c1", server.Submission(quiz_id="q1", mcq=[], short=[]))
        raise AssertionError("채점한 퀴즈를 다시 받음")
    except HTTPException as e:
        assert e.status_code == 409


def test_extras():
    from backend.llm_tasks import drop_overlap
    out = drop_overlap([{"title": "a", "sections": [{"title": "GroupBy 기초"}, {"title": "pivot_table"}]},
                        {"title": "b", "sections": [{"title": "pivot table!"}]}], ["groupby 기초"])
    assert [[x["title"] for x in c["sections"]] for c in out] == [["pivot_table"]]  # 겹친 섹션·빈 챕터는 빠짐
    server = _server()
    if not server:
        return
    ch = {"id": "c1", "title": "t", "prerequisites": [], "sections": []}
    pid = store.new_project({"title": "t", "goal": "g", "chapters": [ch], "extras": [{**ch, "id": "x1", "kind": "satellite", "parent": "c1"}]})
    v = server.project_view(pid)
    assert v["plan"]["extras"][0]["status"] == "available"  # 위성은 모행성을 정복 안 해도 열림
    assert server.get_chapter(store.load_plan(pid), "x1")["kind"] == "satellite"
    assert set(store.chapter_status(store.load_plan(pid), store.load_progress(pid))) == {"c1"}  # 본 항로 진도와 따로


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
