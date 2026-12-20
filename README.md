# AI 학습 플래너 (langchain_deepagent)

**한국어** | [English](<submission/코드 및 실행 방법/03_README.en.md>)

배경 지식과 학습 목표를 입력하면 딥에이전트가 챕터 단위 커리큘럼을 짜고, 챕터마다 강의·튜터 대화·퀴즈·약점 피드백으로 학습을 이어가는 데스크톱 앱입니다.

작품명: **Milky AI** · 팀명: **Ark**

> **대회 제출작.** 본 산출물은 LangChain KR(랭체인코리아)이 주최하고 AIFactory(인공지능팩토리)가 주관하는 “2026 LangChain Personal Agent Hackathon”([대회 페이지](https://aifactory.space/ko/competitions/9326))에 제출하기 위해 작성했습니다.

![아키텍처](architecture.svg)

## 주요 기능

- **학습 계획 생성**: `deepagents` 서브에이전트(지식 분석 → 챕터 설계 → 자료 검색 → 검토)가 선행 관계가 있는 챕터 그래프를 만듭니다. 순환 의존이 있으면 검증에 실패하고, 에이전트가 최대 3번까지 고쳐서 다시 만듭니다.
- **실제 학습 자료**: 자료 URL은 Tavily 검색 결과에서만 가져옵니다.
- **챕터 그래프**: vis-network로 챕터 그래프를 보여 주고, 선행 챕터를 끝내야 다음 챕터가 열립니다.
- **강의 생성**: 먼저 강의 개요를 만들고, 섹션마다 따로 LLM을 호출해 교재처럼 깊게 풀어 씁니다(개념 → 예시 → 흔한 실수 → 확인 질문 → 실습). 분량은 챕터의 예상 학습 시간에 비례하며(1시간당 약 4,000자, 섹션당 2,500~9,000자), 섹션 확장이 실패하면 초안을 그대로 씁니다. 결과는 HTML로 저장합니다.
- **AI 튜터**: 강의 내용을 바탕으로 질문에 답합니다.
- **퀴즈와 채점**: 객관식(4지선다) 10문항과 주관식 3문항을 내고(객관식 보기 순서는 코드에서 무작위로 섞어 정답 위치가 패턴을 띠지 않게 합니다), 주관식은 LLM이 채점합니다(문항당 2점). 정답률 70% 이상이면 통과입니다.
- **검토 화면 배치**: 넓은 화면은 2단(왼쪽 문항, 오른쪽 고정 패널: 문항 번호 그리드·다시 볼 표시·섹션별 진행률·관제 AI·전송)입니다. 같은 섹션 객관식은 한 페이지에 2~3개씩, 주관식과 코드·긴 문항은 1개씩 보여 줍니다. 980px 이하에서는 1문항씩 보이고 패널은 위쪽 번호 줄로 접힙니다. "여러 문항 / 한 문항씩" 전환이 있습니다.
- **새 관심사 이어 가기**: 탐사 기록에서 글자를 드래그하거나, 관제 AI 답 아래 버튼, 행성 지도의 "이 행성에서 더 탐사하기"로 시작합니다. 위성 행성(개념 하나, 짧은 챕터)·갈래 항로(챕터 2~4개, 점선)는 자유 탐사로 잠기지 않고 진도는 본 항로와 따로 셉니다(은하당 12개까지). 기존 목차와 겹치는 섹션은 빼고, 모자란 선행 지식은 위성으로 먼저 넣습니다. 새 은하는 배운 내용을 배경 지식으로 넘겨 새 탐사를 열고, 은하를 완주하면 다음 목표 3개를 추천합니다.
- **약점 분석**: 틀린 개념을 바탕으로 약점과 보완 방향을 알려 줍니다.
- **우주 탐사 테마**: 커리큘럼은 은하, 챕터는 행성으로 부릅니다. 계획을 만든 뒤 LLM이 은하 이름과 챕터별 행성 이름·한 줄 소개를 짓습니다(실패해도 계획 생성은 계속됩니다). 이름이 없는 기존 프로젝트는 열 때 자동으로 이름을 붙입니다.
- **행성 그래프**: 챕터는 SVG 행성으로 그려지고, 선행 관계 단계마다 행성 모양이 달라지며 난이도가 높을수록 크게 표시됩니다. 정복(통과)한 행성에는 깃발과 체크 배지, 초록색 이름이 붙습니다.
- **관제 센터**: 탐사 목록에서 은하 이름, 목적지 행성, 현재 진행 중인 행성을 보여 줍니다.
- **컬렉션**: 퀴즈를 통과한 행성이 배지로 쌓이고, 은하의 모든 행성을 정복하면 은하 배지를 받습니다.

## 구조

```
main.py              딥에이전트 학습 플래너
backend/
  server.py          FastAPI 로컬 서버 (127.0.0.1 전용)
  llm_tasks.py       강의·튜터·퀴즈·채점·약점 분석·은하/행성 이름 LLM 작업
  lecture_html.py    강의 HTML 렌더링
  store.py           프로젝트·진도 JSON 저장
electron/main.js     Electron 메인 프로세스 (Python 백엔드 실행)
renderer/            UI (관제 센터 · 새 탐사 · 컬렉션 · 챕터 화면)
```

Electron이 빈 포트를 찾아 `python -m backend.server`를 실행하고, `/api/health` 응답을 확인한 뒤 창을 엽니다.

## 설치

Python 3과 Node.js가 필요합니다.

```bash
pip install -r requirements.txt
npm install
```

프로젝트 루트에 `.env`를 만듭니다.

```
OPENAI_API_KEY=...
TAVILY_API_KEY=...
MODEL=gpt-6-luna   # 선택, 기본값 gpt-6-luna
EVAL_MODEL=...     # 선택, 강의 섹션 평가용 모델(없으면 MODEL)
VERIFY_MODEL=...   # 선택, 퀴즈 문항 검증용 모델(없으면 MODEL)
```

논문 근거로 넣은 기능(강의 평가·재작성, 문항 검증, 보충 강의, 숙달 기록, 튜터 힌트)과 그 근거는 `docs/논문_근거_수정계획.md`, 구현 설명은 `docs/수정_방법.html`에 있습니다.

API 키 없이 확인할 수 있는 검사는 두 가지입니다.

```bash
python tests/test_core.py                        # LLM 없이 도는 회귀 검사 15건
python "submission/핵심 실행 기록/records.py"     # 실행 기록 10건을 예제 데이터와 대조, 409·중복 요청·403 동작 확인
```

## 실행

**데스크톱 앱**

```bash
npm start
```

Python 실행 파일은 `PYTHON` 환경 변수 → 프로젝트의 `.venv` → 시스템 `python3` 순서로 찾습니다. 가상환경을 쓰려면 프로젝트 루트에 `.venv`를 만들어 두면 됩니다.

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt   # Windows: .venv\Scripts\pip
```

다른 Python을 쓰려면 `PYTHON` 환경 변수로 지정합니다.

```powershell
$env:PYTHON = "python"; npm start
```

학습 데이터는 Electron `userData` 폴더 아래 `data/`에 저장됩니다.

## 주요 API

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/health` | 서버 상태와 API 키 설정 여부 |
| GET / POST | `/api/projects` | 프로젝트 목록 / 새 학습 계획 생성 |
| GET | `/api/projects/{pid}` | 계획과 진도 |
| POST | `/api/projects/{pid}/cosmos` | 은하·행성 이름 붙이기(기존 프로젝트용) |
| POST | `/api/projects/{pid}/chapters/{cid}/lecture` | 강의 생성 (`?force=true`면 다시 생성) |
| GET | `/api/projects/{pid}/chapters/{cid}/lecture.html` | 저장된 강의 HTML |
| POST | `/api/projects/{pid}/chapters/{cid}/chat` | 튜터 대화 |
| GET / POST | `/api/projects/{pid}/chapters/{cid}/quiz` | 현재 퀴즈 조회 / 퀴즈 생성 |
| POST | `/api/projects/{pid}/chapters/{cid}/grade` | 채점과 약점 분석 |
| GET | `/api/jobs/{jid}` | 백그라운드 작업 상태 조회 |

시간이 걸리는 작업(계획·이름 짓기·강의·퀴즈·채점)은 작업 ID를 바로 반환합니다. 결과는 `/api/jobs/{jid}`를 조회해 받습니다.

## Deep Agents 사용 범위

`main.py`의 `create_deep_agent(model, subagents=[knowledge-analyzer, chapter-builder, resource-researcher, curriculum-reviewer], response_format=StudyGraph)`가 학습 계획을 만듭니다. 자료 검색 도구(Tavily)는 `resource-researcher`만 쓰고, 결과는 `validate_graph`가 챕터 ID·중복·선수 ID·순환을 검사해 실패하면 오류를 붙여 최대 3번 다시 요청합니다. 이후 단계(강의, 튜터, 퀴즈, 채점, 약점 분석, 보충 강의, 위성·갈래)는 `backend/llm_tasks.py`의 구조화 출력 LLM 호출입니다.

## 한계

- 계획, 강의, 문항, 채점이 모델 응답에 의존하고 검증도 LLM이 하므로 오류를 완전히 걸러 내지 못합니다.
- Deep Agents는 계획 생성에만 쓰고, 강의·퀴즈·채점은 고정된 처리 순서입니다.
- 학습 효과를 사람 대상으로 측정하지 않았습니다. 예제 데이터는 프로젝트 1개, 채점 1회입니다.
- 한 PC, 한 사용자, 파일 저장 기준이며 설치 파일(exe)은 없습니다. OpenAI API를 쓰므로 인터넷 연결이 필요합니다.
- 이미지 주소 확인과 실제 접속 사이에 DNS가 바뀌는 경우(DNS rebinding)는 막지 못합니다.
