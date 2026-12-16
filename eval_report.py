"""저장된 결과로 효과 측정 표를 만든다 (#8, docs/수정_방법.html). LLM을 부르지 않는다.

python eval_report.py                       # ./data
python eval_report.py --data <userData>/data
→ docs/평가_결과.md
"""
import argparse
import json
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def read(p: Path, default=None):
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default


def avg(xs):
    return round(sum(xs) / len(xs), 2) if xs else None


def report(data: Path) -> str:
    lec_rows, quiz_rows, ver_rows = [], [], []
    for d in sorted((data / "projects").glob("*")):
        plan = read(d / "plan.json")
        if not plan:
            continue
        prog = read(d / "progress.json", {"chapters": {}})
        for c in plan["chapters"]:
            name = f'{plan.get("galaxy") or plan["title"]} / {c.get("planet") or c["title"]}'
            lec = read(d / f'lecture_{c["id"]}.json')
            if lec:
                qs = [s["quality"] for s in lec["sections"] if s.get("quality")]
                if qs:
                    crit = {k: avg([q["scores"][k] for q in qs]) for k in qs[0]["scores"]}
                    lec_rows.append([name, len(lec["sections"]), avg([q["rounds"][0] for q in qs]),
                                     avg([q["final"] for q in qs]),
                                     sum(len(q["rounds"]) > 1 for q in qs),
                                     " · ".join(f"{k} {v}" for k, v in crit.items()),
                                     len(lec.get("supplements", []))])
            att = prog["chapters"].get(c["id"], {}).get("attempts", [])
            if att:
                passed = next((i + 1 for i, a in enumerate(att) if a["ratio"] >= 0.7), None)
                quiz_rows.append([name, len(att), round(att[0]["ratio"], 2),
                                  round(max(a["ratio"] for a in att), 2), passed or "-"])
            q = read(d / f'quiz_{c["id"]}.json')
            if q and q.get("verify"):
                v = q["verify"]
                ver_rows.append([name, v["asked"], v["dropped_mismatch"], v["dropped_ambiguous"]])

    def table(head, rows):
        if not rows:
            return "_기록 없음_\n"
        lines = ["| " + " | ".join(head) + " |", "|" + "---|" * len(head)]
        lines += ["| " + " | ".join(str(x) for x in r) + " |" for r in rows]
        return "\n".join(lines) + "\n"

    return (
        f"# 평가 결과\n\n작성일: {date.today()} · 데이터: `{data}`\n\n"
        "## 강의 품질 (#1 평가·재작성 루프)\n\n점수는 평가 기준 평균(1~10, CIDDP 5기준 + 정확성).\n\n"
        + table(["챕터", "섹션", "첫 판 평균", "최종 평균", "다시 쓴 섹션", "기준별 평균", "보충 강의"], lec_rows)
        + "\n## 퀴즈 성과\n\n"
        + table(["챕터", "시도", "첫 시도", "최고", "통과한 시도"], quiz_rows)
        + "\n## 문항 검증 (#2, 마지막 퀴즈 기준)\n\n"
        + table(["챕터", "낸 객관식", "버림: 정답 불일치", "버림: 모호"], ver_rows)
    )


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, default=ROOT / "data")
    args = ap.parse_args()
    out = ROOT / "docs" / "평가_결과.md"
    out.write_text(report(args.data), encoding="utf-8")
    print(out)
