# AI Study Planner (langchain_deepagent)

[한국어](03_README.md) | **English**

A desktop app where you enter your background knowledge and learning goal, a deep agent builds a chapter-based curriculum, and each chapter continues with a lecture, tutor chat, quiz and weakness feedback.

Project: **Milky AI** · Team: **Ark**

> **Hackathon submission.** This work was prepared as a submission to the 2026 LangChain Personal Agent Hackathon ([competition page](https://aifactory.space/ko/competitions/9326)), hosted by LangChain KR and organized by AIFactory.

![Architecture](architecture.en.svg)

The app UI is in Korean. UI names in parentheses below are the Korean labels shown on screen.

## Features

- **Study plan generation**: `deepagents` subagents (knowledge analysis → chapter design → resource search → review) build a chapter graph with prerequisites. A cyclic dependency fails validation, and the agent fixes and rebuilds it up to 3 times.
- **Real study resources**: resource URLs come only from Tavily search results.
- **Chapter graph**: shows the chapter graph with vis-network; the next chapter unlocks only after its prerequisites are finished.
- **Lecture generation**: first an outline, then a separate LLM call per section writes it out in depth like a textbook (concept → examples → common mistakes → check questions → practice). Length scales with the chapter's estimated study time (about 4,000 characters per hour, 2,500–9,000 per section); if expanding a section fails, the draft is used. The result is saved as HTML.
- **AI tutor**: answers questions based on the lecture.
- **Quiz and grading**: 10 multiple-choice (4 options) and 3 short-answer questions (multiple-choice options are shuffled in code so the answer position has no pattern); short answers are graded by the LLM (2 points each). 70% or more passes.
- **Review screen layout**: on wide screens, two columns (questions on the left; a fixed panel on the right with a question grid, review flags, progress per section, the mission-control AI and submit). Multiple-choice questions from the same section show 2–3 per page; short-answer, code and long questions one per page. At 980px or below, one question at a time with the panel collapsed into a number bar at the top. A “several / one at a time” toggle is provided.
- **Following new interests**: start by dragging text in the expedition log, from the button under a mission-control AI answer, or with “Explore more from this planet” on the planet map. Satellite planets (one concept, a short chapter) and branch routes (2–4 chapters, dotted lines) are free exploration: never locked, with progress counted separately from the main route (up to 12 per galaxy). Sections overlapping the existing curriculum are dropped, and missing prerequisites are added first as satellites. A new galaxy passes what was learned as background knowledge to a new expedition, and finishing a galaxy recommends 3 next goals.
- **Weakness analysis**: explains weaknesses and how to address them based on the concepts answered wrong.
- **Space exploration theme**: a curriculum is called a galaxy and a chapter a planet. After the plan is made, the LLM names the galaxy and gives each chapter a planet name and a one-line motto (plan creation continues even if this fails). Existing projects without names are named automatically when opened.
- **Planet graph**: chapters are drawn as SVG planets; the planet shape changes with each prerequisite level and harder chapters are drawn larger. Conquered (passed) planets get a flag, a check badge and a green name.
- **Mission Control (관제 센터)**: the expedition list shows the galaxy name, destination planet and the planet currently in progress.
- **Collection (컬렉션)**: planets whose quiz you passed collect as badges, and conquering every planet in a galaxy earns a galaxy badge.

## Structure

```
main.py              deep-agent study planner
backend/
  server.py          FastAPI local server (127.0.0.1 only)
  llm_tasks.py       LLM tasks: lecture, tutor, quiz, grading, weakness analysis, galaxy/planet names
  lecture_html.py    lecture HTML rendering
  store.py           project and progress JSON storage
electron/main.js     Electron main process (launches the Python backend)
renderer/            UI (Mission Control · New Expedition · Collection · chapter screens)
```

Electron finds a free port, runs `python -m backend.server`, waits for a response from `/api/health`, and then opens the window.

## Install

Requires Python 3 and Node.js.

```bash
pip install -r requirements.txt
npm install
```

Create `.env` in the project root.

```
OPENAI_API_KEY=...
TAVILY_API_KEY=...
MODEL=gpt-6-luna   # optional, default gpt-6-luna
EVAL_MODEL=...     # optional, model for scoring lecture sections (MODEL if unset)
VERIFY_MODEL=...   # optional, model for verifying quiz questions (MODEL if unset)
```

The features added from papers (lecture scoring and rewriting, question verification, supplementary lectures, mastery records, tutor hints) and their grounds are in `docs/논문_근거_수정계획.md` (paper-based revision plan); the implementation notes are in `docs/수정_방법.html` (Korean).

Two checks run without an API key.

```bash
python tests/test_core.py                        # 15 LLM-free regression checks
python "submission/핵심 실행 기록/records.py"     # re-check 10 run records against the sample data; confirms 409, duplicate requests, 403
```

## Run

**Desktop app**

```bash
npm start
```

The Python executable is looked up in this order: the `PYTHON` environment variable → the project's `.venv` → system `python3`. To use a virtual environment, create `.venv` in the project root.

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt   # Windows: .venv\Scripts\pip
```

To use a different Python, set the `PYTHON` environment variable.

```powershell
$env:PYTHON = "python"; npm start
```

Study data is stored under `data/` in Electron's `userData` folder.

## Main API

| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | Server status and whether API keys are set |
| GET / POST | `/api/projects` | List projects / create a new study plan |
| GET | `/api/projects/{pid}` | Plan and progress |
| POST | `/api/projects/{pid}/cosmos` | Name the galaxy and planets (for existing projects) |
| POST | `/api/projects/{pid}/chapters/{cid}/lecture` | Generate the lecture (`?force=true` regenerates) |
| GET | `/api/projects/{pid}/chapters/{cid}/lecture.html` | Saved lecture HTML |
| POST | `/api/projects/{pid}/chapters/{cid}/chat` | Tutor chat |
| GET / POST | `/api/projects/{pid}/chapters/{cid}/quiz` | Get the current quiz / generate a quiz |
| POST | `/api/projects/{pid}/chapters/{cid}/grade` | Grading and weakness analysis |
| GET | `/api/jobs/{jid}` | Background job status |

Long tasks (plan, naming, lecture, quiz, grading) return a job ID immediately. Get the result by polling `/api/jobs/{jid}`.

## Use of Deep Agents

`create_deep_agent(model, subagents=[knowledge-analyzer, chapter-builder, resource-researcher, curriculum-reviewer], response_format=StudyGraph)` in `main.py` builds the study plan. Only `resource-researcher` uses the resource search tool (Tavily), and `validate_graph` checks chapter IDs, duplicates, prerequisite IDs and cycles; on failure it asks again with the error attached, up to 3 times. Later steps (lecture, tutor, quiz, grading, weakness analysis, supplementary lectures, satellites and branches) are structured-output LLM calls in `backend/llm_tasks.py`.

## Limitations

- Plan, lectures, questions and grading depend on model output, and verification is also done by an LLM, so not every error is filtered out.
- Deep Agents is used only for planning; lectures, quizzes and grading follow a fixed order.
- Learning effect has not been measured with people. The sample data is 1 project and 1 grading.
- One PC, one user, file storage; no installer (exe). Needs an internet connection because the LLM is the OpenAI API.
- Cannot block DNS changes between checking an image address and connecting to it (DNS rebinding).
