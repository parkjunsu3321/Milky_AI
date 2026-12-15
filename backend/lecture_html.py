"""구조화된 강의(dict)를 자체 완결형 HTML 문서로 렌더링한다."""
import html
import re

import markdown

_SCRIPT = re.compile(r"<\s*/?\s*(script|iframe|object|embed|link|meta)[^>]*>", re.I)
_ON_ATTR = re.compile(r"\son\w+\s*=", re.I)

CSS = """
:root{color-scheme:light dark}
body{font-family:-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif;line-height:1.75;
max-width:820px;margin:0 auto;padding:32px 28px 80px;color:#1f2430;background:#fff}
@media(prefers-color-scheme:dark){body{color:#e6e8ee;background:#14161c}
pre,code{background:#1f2330!important}th{background:#1f2330!important}
.box{background:#1b2030!important}a{color:#8ab4ff!important}}
h1{font-size:1.9rem;margin-bottom:.3rem}h2{margin-top:2.4rem;padding-top:1rem;border-top:1px solid #8884}
.overview{font-size:1.05rem;opacity:.85}
pre{background:#f3f4f8;padding:14px 16px;border-radius:10px;overflow:auto}
code{background:#f3f4f8;padding:1px 5px;border-radius:5px;font-size:.92em}pre code{padding:0}
table{border-collapse:collapse;margin:1rem 0}th,td{border:1px solid #8885;padding:6px 12px}th{background:#f3f4f8}
.box{background:#eef3ff;border-radius:12px;padding:14px 20px;margin:1.6rem 0}
.box h3{margin:.2rem 0 .5rem}a{color:#2456d6}
.ref small{opacity:.7}
.sup h2{margin-top:.4rem;padding-top:0;border:0}
"""


def _md(text: str) -> str:
    out = markdown.markdown(text, extensions=["fenced_code", "tables", "sane_lists"])
    return _ON_ATTR.sub(" data-x=", _SCRIPT.sub("", out))


def render(lec: dict) -> str:
    e = html.escape
    secs = "".join(
        f'<section id="s{i}"><h2>{i + 1}. {e(s["title"])}</h2>{_md(s["body_markdown"])}</section>'
        for i, s in enumerate(lec["sections"])
    )
    take = "".join(f"<li>{e(t)}</li>" for t in lec["key_takeaways"])
    kinds = {"book": "서적", "course": "강의", "documentation": "문서", "article": "글"}
    refs = "".join(
        f'<li class="ref"><a href="{e(r["url"])}" target="_blank" rel="noreferrer">'
        f'{e(r["title"])}</a> <small>[{kinds.get(r["kind"], r["kind"])}]</small><br>{e(r["why"])}</li>'
        for r in lec["references"]
    )
    refs_box = f'<div class="box"><h3>📚 참고 서적·강의</h3><ul>{refs}</ul></div>' if refs else ""
    # 퀴즈 결과로 만든 보충 강의(#3)는 맨 위에 둔다
    sups = "".join(
        f'<section><h3>{e(s["title"])}</h3>{_md(s["body_markdown"])}</section>'
        for s in lec.get("supplements", [])
    )
    sup_box = f'<div class="box sup"><h2>🔁 보충 강의 (퀴즈 결과 반영)</h2>{sups}</div>' if sups else ""
    return (
        f'<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">'
        f'<title>{e(lec["title"])}</title><style>{CSS}</style></head><body>'
        f'<h1>{e(lec["title"])}</h1><p class="overview">{e(lec["overview"])}</p>'
        f'{sup_box}{secs}<div class="box"><h3>✅ 핵심 정리</h3><ul>{take}</ul></div>{refs_box}'
        f'</body></html>'
    )
