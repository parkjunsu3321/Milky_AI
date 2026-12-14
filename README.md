# AI 학습 플래너 (langchain_deepagent)

배경 지식과 학습 목표를 입력하면 딥에이전트가 챕터 단위 커리큘럼을 짜고, 챕터마다 강의·튜터 대화·퀴즈·약점 피드백으로 학습을 이어가는 데스크톱 앱입니다.

- 대회 페이지: https://aifactory.space/ko/competitions/9326

![아키텍처](architecture.svg)

## 주요 기능

- **학습 계획 생성**: `deepagents` 서브에이전트(지식 분석 → 챕터 설계 → 자료 검색 → 검토)가 선행 관계가 있는 챕터 그래프를 만듭니다. 순환 의존이 있으면 검증에 실패하고, 에이전트가 최대 3번까지 고쳐서 다시 만듭니다.
- **실제 학습 자료**: 자료 URL은 Tavily 검색 결과에서만 가져옵니다.
- **챕터 그래프**: vis-network로 챕터 그래프를 보여 주고, 선행 챕터를 끝내야 다음 챕터가 열립니다.
- **강의 생성**: 챕터별 강의를 생성해 HTML로 저장합니다.
- **AI 튜터**: 강의 내용을 바탕으로 질문에 답합니다.
- **퀴즈와 채점**: 객관식(4지선다)과 주관식 문제를 내고, 주관식은 LLM이 채점합니다(문항당 2점). 정답률 70% 이상이면 통과입니다.
- **약점 분석**: 틀린 개념을 바탕으로 약점과 보완 방향을 알려 줍니다.

## 구조

```
main.py              딥에이전트 학습 플래너 (CLI로 단독 실행도 가능)
backend/
  server.py          FastAPI 로컬 서버 (127.0.0.1 전용)
  llm_tasks.py       강의·튜터·퀴즈·채점·약점 분석 LLM 작업
  lecture_html.py    강의 HTML 렌더링
  store.py           프로젝트·진도 JSON 저장
electron/main.js     Electron 메인 프로세스 (Python 백엔드 실행)
renderer/            UI (index.html, app.js, style.css)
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
```

## 실행

**데스크톱 앱**

```bash
npm start
```

Python 실행 파일 이름이 `python3`이 아니면(예: Windows) `PYTHON` 환경 변수로 지정합니다.

```powershell
$env:PYTHON = "python"; npm start
```

학습 데이터는 Electron `userData` 폴더 아래 `data/`에 저장됩니다.

**CLI로 학습 계획만 생성**

```bash
python main.py
```

배경 지식과 목표를 입력하면 `output/`에 `study_plan.json`, `study_graph.json`, `study_graph.html`이 생성됩니다.

## 주요 API

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/health` | 서버 상태와 API 키 설정 여부 |
| GET / POST | `/api/projects` | 프로젝트 목록 / 새 학습 계획 생성 |
| GET | `/api/projects/{pid}` | 계획과 진도 |
| POST | `/api/projects/{pid}/chapters/{cid}/lecture` | 강의 생성 |
| POST | `/api/projects/{pid}/chapters/{cid}/chat` | 튜터 대화 |
| POST | `/api/projects/{pid}/chapters/{cid}/quiz` | 퀴즈 생성 |
| POST | `/api/projects/{pid}/chapters/{cid}/grade` | 채점과 약점 분석 |
| GET | `/api/jobs/{jid}` | 백그라운드 작업 상태 조회 |

시간이 걸리는 작업(계획·강의·퀴즈·채점)은 작업 ID를 바로 반환합니다. 결과는 `/api/jobs/{jid}`를 조회해 받습니다.
