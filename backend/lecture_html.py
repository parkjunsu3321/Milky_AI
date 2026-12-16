"""구조화된 강의(dict)를 자체 완결형 HTML 문서로 렌더링한다."""
import html
import re

import markdown

try:
    from latex2mathml.converter import convert as _tex2mathml
except ImportError:  # 설치 전에는 TeX 원문을 그대로 보여 준다
    _tex2mathml = None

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
pre,code{font-family:Consolas,"Cascadia Code","Cascadia Mono",Menlo,"DejaVu Sans Mono",monospace}
details.answer{margin:1rem 0;padding:8px 14px;border:1px dashed #8886;border-radius:10px}
details.answer summary{cursor:pointer;font-weight:700}
table{border-collapse:collapse;margin:1rem 0}th,td{border:1px solid #8885;padding:6px 12px}th{background:#f3f4f8}
.box{background:#eef3ff;border-radius:12px;padding:14px 20px;margin:1.6rem 0}
.box h3{margin:.2rem 0 .5rem}a{color:#2456d6}
.ref small{opacity:.7}
.sup h2{margin-top:.4rem;padding-top:0;border:0}
math{font-size:1.1em}math[display=block]{margin:1rem 0;overflow-x:auto}
img{max-width:100%;border-radius:10px;display:block;margin:1rem auto .3rem}
"""


# 코드는 건드리지 않고(첫 그룹) 수식 $$..$$ \\[..\\] (블록), \\(..\\) (인라인)만 잡는다.
_TOKEN = re.compile(r"(```.*?```|`[^`\n]*`)|\$\$(.+?)\$\$|\\\[(.+?)\\\]|\\\((.+?)\\\)", re.S)


def _mathml(tex: str, block: bool) -> str:
    if _tex2mathml:
        try:
            return _tex2mathml(tex, display="block" if block else "inline")
        except Exception:  # noqa: BLE001  못 바꾸는 수식은 원문으로
            pass
    return f'<code class="tex">{html.escape(tex)}</code>'


def math_to_html(text: str, wrap=None) -> str:
    """코드 밖의 수식을 MathML로 바꾼다. 마크다운은 백슬래시를 지워 수식을 깨뜨리므로 먼저 처리한다.
    wrap이 있으면 바꾼 HTML 대신 wrap(html)을 넣는다(자리표시자용)."""
    def sub(m):
        if m.group(1):
            return m.group(1)
        block = m.group(4) is None
        out = _mathml((m.group(2) or m.group(3) or m.group(4)).strip(), block)
        return wrap(out) if wrap else out
    return _TOKEN.sub(sub, text)


def _md(text: str) -> str:
    maths: list[str] = []

    def hold(h: str) -> str:  # 마크다운이 MathML 안을 고치지 않게 자리표시자로 뺐다가 되돌린다
        maths.append(h)
        return f"MATHPH{len(maths) - 1}X"
    out = markdown.markdown(math_to_html(text, hold), extensions=["fenced_code", "tables", "sane_lists"])
    out = re.sub(r"MATHPH(\d+)X", lambda m: maths[int(m.group(1))], out)
    return _ON_ATTR.sub(" data-x=", _SCRIPT.sub("", out))


def _plain(t: str) -> str:
    return re.sub(r"[\W\d_]+", "", t)


def drop_dup_title(body: str, title: str) -> str:
    """본문 첫 줄이 섹션 제목과 같은 마크다운 제목이면 뺀다(h2 바로 아래 같은 제목이 또 나오지 않게)."""
    m = re.match(r"\s*#{1,6}\s+(.+?)\s*#*\s*(\n|$)", body)
    return body[m.end():] if m and _plain(m.group(1)) == _plain(title) else body


# 확인 질문의 '### 정답' 이하를 접어 둔다(먼저 풀어 보게)
_ANSWER = re.compile(r"<h([2-4])>[^<\w]*정답[^<]{0,12}</h\1>(.*)$", re.S)


def _section_html(body: str, title: str) -> str:
    return _ANSWER.sub(r'<details class="answer"><summary>정답 보기</summary>\2</details>',
                       _md(drop_dup_title(body, title)))


def _inline(t: str) -> str:  # 짧은 글(핵심 정리 등)의 `코드`만 살린다
    return re.sub(r"`([^`\n]+)`", r"<code>\1</code>", html.escape(t))


def render(lec: dict, passed: bool = False) -> str:
    e = html.escape
    secs = "".join(
        f'<section id="s{i}"><h2>{i + 1}. {e(s["title"])}</h2>{_section_html(s["body_markdown"], s["title"])}</section>'
        for i, s in enumerate(lec["sections"])
    )
    take = "".join(f"<li>{_inline(t)}</li>" for t in lec["key_takeaways"])
    kinds = {"book": "서적", "course": "강의", "documentation": "문서", "article": "글"}
    refs = "".join(
        f'<li class="ref"><a href="{e(r["url"])}" target="_blank" rel="noreferrer">'
        f'{e(r["title"])}</a> <small>[{kinds.get(r["kind"], r["kind"])}]</small><br>{e(r["why"])}</li>'
        for r in lec["references"]
    )
    refs_box = f'<div class="box"><h3>📚 보급품 · 참고 서적과 강의</h3><ul>{refs}</ul></div>' if refs else ""
    # 퀴즈 결과로 만든 보충 강의(#3)는 맨 위에 둔다
    sups = "".join(
        f'<section><h3>{e(s["title"])}</h3>{_md(s["body_markdown"])}</section>'
        for s in lec.get("supplements", [])
    )
    # 통과한 뒤에는 복습용으로 접어 둔다
    sup_box = ("" if not sups else
               f'<details class="box sup"><summary>📚 복습용 보충 탐사 기록 (검토 통과)</summary>{sups}</details>' if passed
               else f'<div class="box sup"><h2>🔁 보충 탐사 기록 (검토 결과 반영)</h2>{sups}</div>')
    return (
        f'<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">'
        f'<meta name="referrer" content="no-referrer">'
        f'<title>{e(lec["title"])}</title><style>{CSS}</style></head><body>'
        f'<h1>{e(lec["title"])}</h1><p class="overview">{e(lec["overview"])}</p>'
        f'{sup_box}{secs}<div class="box"><h3>✅ 핵심 정리</h3><ul>{take}</ul></div>{refs_box}'
        f'</body></html>'
    )
