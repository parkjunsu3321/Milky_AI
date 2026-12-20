"""핵심 실행 기록 10건을 예제 데이터와 코드에서 다시 만들고 확인한다. API 키 없이 실행된다.

    python records.py           # 저장된 records/*.json 이 예제 데이터와 맞는지, 8~10번 동작이 그대로인지 확인
    python records.py --save    # 예제 데이터에서 records/*.json 을 다시 만든다

1~7번은 예제_데이터/sample_project 에 남은 실제 LLM 실행 결과에서 값을 읽는다.
8~10번은 저장소의 backend/server.py 를 불러와 실제로 호출해 확인한다(저장소 루트가 없으면 건너뜀).
"""
import json
import os
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
SAMPLE = HERE.parent / "코드 및 실행 방법" / "예제_데이터" / "sample_project"
OUT = HERE / "records"
REPO = HERE.parent.parent  # submission/ 의 부모 = 저장소 루트


def load(name):
    return json.loads((SAMPLE / name).read_text(encoding="utf-8"))


def build():
    plan, progress = load("plan.json"), load("progress.json")
    quiz, results = load("quiz_chapter_01.json"), load("results_chapter_01.json")
    lec1, lec2 = load("lecture_chapter_01.json"), load("lecture_chapter_02.json")
    ch = {c["id"]: c for c in plan["chapters"]}
    rounds1 = {s["title"]: s["quality"]["rounds"] for s in lec1["sections"]}
    rounds2 = {s["title"]: s["quality"]["rounds"] for s in lec2["sections"]}
    res = results[0]
    cp = progress["chapters"]["chapter_01"]
    wrong_mcq = [m for m in res["mcq"] if not m["correct"]]
    q3 = next(m for m in res["mcq"] if m["index"] == 3)
    w3 = next(w for w in res["feedback"]["weaknesses"] if w["concept"] == "특징 맵 크기 계산")

    recs = []

    def add(rid, kind, title, situation, decision, result, evidence, source="sample_project"):
        recs.append({"id": rid, "kind": kind, "title": title, "source": source,
                     "situation": situation, "decision": decision, "result": result, "evidence": evidence})

    add("01-plan", "실행", "학습 계획 생성 (Deep Agents)",
        {"background": plan["background"], "goal": plan["goal"]},
        "knowledge-analyzer 가 아는 것과 부족한 것을 나누고, chapter-builder → resource-researcher(Tavily) → "
        "curriculum-reviewer 를 거쳐 StudyGraph 로 반환. 그래프 검증(ID 형식, 중복, 선수 ID, 순환) 통과",
        {"known_knowledge": plan["known_knowledge"],
         "missing_knowledge_count": len(plan["missing_knowledge"]),
         "skills": [{"name": s["name"], "level": s["level"]} for s in plan["skills"]],
         "chapters": [{"id": c["id"], "title": c["title"], "prerequisites": c["prerequisites"],
                       "resources": len(c["resources"]), "hours": c["estimated_hours"]} for c in plan["chapters"]],
         "total_hours": sum(c["estimated_hours"] for c in plan["chapters"]),
         "total_resources": sum(len(c["resources"]) for c in plan["chapters"])},
        [{"file": "plan.json", "path": "chapters[*]"}])

    add("02-no-resource", "보류", "근거 없는 자료는 만들지 않음",
        {"chapter": "chapter_06", "title": ch["chapter_06"]["title"]},
        "규칙: 검색 도구가 반환한 실제 URL만 사용하고, 쓸 만한 결과가 없으면 개수를 줄인다",
        {"resources": ch["chapter_06"]["resources"],
         "other_chapters": {c: len(ch[c]["resources"]) for c in ch if c != "chapter_06"}},
        [{"file": "plan.json", "path": "chapters[chapter_06].resources", "value": []}])

    t2 = "시퀀스 입력과 정답의 관계"
    add("03-rewrite", "수정", "강의 섹션 평가 후 재작성",
        {"lecture": "chapter_02", "section": t2},
        "6개 기준 평가 평균 또는 정확성이 8.0 미만이면 평가 의견을 넣어 다시 씀(섹션당 최대 2회)",
        {"rounds": rounds2[t2],
         "same_rule_in_chapter_01": {k: v for k, v in rounds1.items() if len(v) > 1}},
        [{"file": "lecture_chapter_02.json", "path": f"sections[{t2}].quality.rounds", "value": rounds2[t2]}])

    t1 = "시퀀스 문제의 입력과 출력"
    add("04-keep", "보류", "기준을 넘은 섹션은 손대지 않음",
        {"lecture": "chapter_01", "section": t1},
        "첫 평가에서 기준을 넘어 다시 쓰지 않음(추가 LLM 호출 없음)",
        {"rounds": rounds1[t1]},
        [{"file": "lecture_chapter_01.json", "path": f"sections[{t1}].quality.rounds", "value": rounds1[t1]}])

    v = quiz["verify"]
    add("05-drop-questions", "거절", "퀴즈 문항 검증에서 문항 제외",
        {"chapter": "chapter_01", "asked": v["asked"]},
        "출제와 별개의 호출이 정답을 모르는 상태로 풀어 보고 정답 불일치·모호·범위 밖·자명한 문항을 뺌",
        {"kept": len(quiz["multiple_choice"]), "short_answer": len(quiz["short_answer"]),
         "dropped": {k: v[k] for k in ("dropped_mismatch", "dropped_ambiguous", "dropped_obvious", "dropped_off_scope")},
         "difficulty_order": [q["difficulty"] for q in quiz["multiple_choice"]]},
        [{"file": "quiz_chapter_01.json", "path": "verify"}])

    add("06-grade", "실행", "채점과 약점 분석",
        {"chapter": "chapter_01", "mcq": len(res["mcq"]), "short": len(res["short"])},
        "객관식은 정답 대조, 주관식은 LLM 이 문항당 0~2점 채점. 틀린 개념을 묶어 근거와 복습 방법 작성, 개념별 숙달 누적",
        {"score": res["score"], "max_score": res["max_score"], "ratio": res["ratio"], "passed": res["passed"],
         "wrong_mcq": len(wrong_mcq), "short_scores": [s["score"] for s in res["short"]],
         "weaknesses": [w["concept"] for w in cp["weaknesses"]],
         "example": {"screen_no": q3["index"] + 1, "question": q3["question"],
                     "chosen": q3["choices"][q3["chosen"]], "answer": q3["choices"][q3["answer_index"]],
                     "explanation": q3["explanation"], "llm_weakness_evidence": w3["evidence"],
                     "note": "이 채점은 문항 번호를 1부터 넘기는 수정(커밋 7cf2075) 전에 실행되어 약점 설명의 "
                             "'문항 3'은 0부터 센 번호(화면 4번)이고, 고른 답도 실제 기록(26×26×8)과 다르게 적혔다. "
                             "점수와 정오 판정은 코드가 계산해 영향 없음"},
         "mastery_concepts": len(cp["mastery"])},
        [{"file": "results_chapter_01.json", "path": "[0]"}, {"file": "progress.json", "path": "chapters.chapter_01"}])

    add("07-no-supplement", "보류", "통과했으므로 보충 강의는 만들지 않음",
        {"chapter": "chapter_01", "ratio": res["ratio"], "weaknesses": len(cp["weaknesses"])},
        "보충 강의는 '통과하지 못함 그리고 약점 있음'일 때만 생성(backend/server.py grade). 약점은 다음 강의·퀴즈·튜터에 누적 반영",
        {"supplements": len(lec1.get("supplements", []))},
        [{"file": "lecture_chapter_01.json", "path": "supplements", "value": "없음"}])

    add("08-regrade-locked", "거절", "이미 채점한 퀴즈 재제출 거절",
        {"request": "채점이 끝난(graded) 퀴즈 ID로 다시 제출"},
        "같은 문항으로 다시 점수를 받으면 숙달 기록이 왜곡되므로 재응시는 새 문항으로만",
        {"status": 409, "detail": "이미 채점한 검토입니다. 새 검토를 받아 주세요."},
        [{"file": "backend/server.py", "path": "grade()"}, {"file": "tests/test_core.py", "path": "test_grade_lock_and_numbering"}],
        source="code")

    add("09-dedupe", "중복", "같은 요청은 한 번만 실행",
        {"request": "생성 중 버튼 재클릭 또는 새로 고침"},
        "요청마다 키(예: quiz:프로젝트:챕터)를 두고 같은 키의 작업이 돌고 있으면 그 작업 ID를 돌려줌",
        {"same_key_same_job": True, "other_key_new_job": True},
        [{"file": "backend/server.py", "path": "run_job()"}, {"file": "tests/test_core.py", "path": "test_job_reuse"}],
        source="code")

    add("10-auth", "거절", "승인되지 않은 접근 거절",
        {"request": "같은 PC의 다른 프로그램이 /api/projects 를 토큰 없이 호출"},
        "실행마다 새로 만드는 토큰을 앱 창 요청에만 붙이고, 토큰 없는 요청은 거절",
        {"without_token": 403, "with_token": 200, "health_without_token": 200},
        [{"file": "backend/server.py", "path": "_auth()"}, {"file": "electron/main.js", "path": "STUDY_TOKEN"}],
        source="code")
    return recs


def check_code():
    """8~10번: 저장소 코드를 실제로 불러 확인한다."""
    if not (REPO / "backend" / "server.py").exists():
        return {"skip": "저장소 루트(backend/server.py)를 찾지 못함"}
    os.environ["STUDY_DATA_DIR"] = tempfile.mkdtemp()
    os.environ["STUDY_TOKEN"] = token = "records-check"
    os.environ.setdefault("OPENAI_API_KEY", "test")
    os.environ.setdefault("TAVILY_API_KEY", "test")
    sys.path.insert(0, str(REPO))
    import threading
    from fastapi import HTTPException
    from fastapi.testclient import TestClient
    from backend import server, store

    out = {}
    pid = store.new_project({"title": "t", "goal": "g", "chapters": [{"id": "c1", "title": "t", "prerequisites": [], "sections": []}]})
    store.write_json(server.quiz_path(pid, "c1"), {"id": "q1", "graded": True, "multiple_choice": [], "short_answer": []})
    try:
        server.grade(pid, "c1", server.Submission(quiz_id="q1", mcq=[], short=[]))
        out["08-regrade-locked"] = {"status": None}
    except HTTPException as e:
        out["08-regrade-locked"] = {"status": e.status_code, "detail": e.detail}

    gate = threading.Event()
    a = server.run_job(gate.wait, "dup")
    out["09-dedupe"] = {"same_key_same_job": server.run_job(gate.wait, "dup") == a,
                        "other_key_new_job": server.run_job(gate.wait, "other") != a}
    gate.set()

    c = TestClient(server.app)
    out["10-auth"] = {"without_token": c.get("/api/projects").status_code,
                      "with_token": c.get("/api/projects", headers={"x-study-token": token}).status_code,
                      "health_without_token": c.get("/api/health").status_code}
    return out


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    recs = build()
    if "--save" in sys.argv:
        OUT.mkdir(exist_ok=True)
        for r in recs:
            (OUT / f"{r['id']}.json").write_text(json.dumps(r, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"saved {len(recs)} records -> {OUT}")
        return

    bad = 0
    for r in recs:
        f = OUT / f"{r['id']}.json"
        ok = f.exists() and json.loads(f.read_text(encoding="utf-8")) == r
        bad += not ok
        print(("ok  " if ok else "DIFF"), r["id"], r["kind"], r["title"])
    code = check_code()
    if "skip" in code:
        print("skip 8~10:", code["skip"])
    else:
        for rid, got in code.items():
            want = next(r for r in recs if r["id"] == rid)["result"]
            ok = all(got.get(k) == v for k, v in want.items())
            bad += not ok
            print(("ok  " if ok else "FAIL"), rid, "실행 확인", got)
    print("모두 일치" if not bad else f"불일치 {bad}건")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
