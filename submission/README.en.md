# Milky AI Submission

[한국어](README.md) | **English**

A local study agent that takes care of everything from study order to review, once you set a goal. Enter what you know now and what you want to learn; LangChain Deep Agents builds the curriculum, and each chapter continues on your own PC with a lecture, a tutor, a quiz and weakness review.

Team: **Ark** · Pinned commit: `fd146d4`

> **Hackathon submission.** This work was prepared as a submission to the 2026 LangChain Personal Agent Hackathon, hosted by LangChain KR and organized by AIFactory.

| Item | Details |
|---|---|
| Hackathon | [2026 LangChain Personal Agent Hackathon](https://aifactory.space/ko/competitions/9326) |
| Task | Build a personal agent with LangChain Deep Agents that helps one person with work, study or daily life |
| Theme | “Can it notice what needs to be done without me asking every time, and prepare a next step that actually helps?” |
| User | Someone studying a new field alone |
| What we built | Finds prerequisite knowledge missing from the learner's background to order the chapters, and accumulates weaknesses from wrong quiz answers into later lectures, questions and supplementary lectures |

The app UI is in Korean. Screenshots and sample data (chapter titles, lecture text) are in Korean; the documents below explain them in English.

## Documents

In suggested reading order.

| # | Document | Contents |
|---|---|---|
| 1 | [Milky AI Description.pdf](<Milky AI Description.pdf>) · [한국어](<Milky AI 설명서.pdf>) | 10-page description: overview, before/after, architecture, Deep Agents, reference papers, example, decision log, limitations |
| 2 | [시연 영상/Milky AI Demo (EN).mp4](<시연 영상/Milky AI Demo (EN).mp4>) · [한국어](<시연 영상/Milky AI 시연영상.mp4>) | Demo video, 2 min 22 s. The English version has English narration (Piper local speech synthesis) and burned-in English subtitles over the same footage; subtitles also as [.srt](<시연 영상/Milky AI Demo (EN).srt>) |
| 3 | [코드 및 실행 방법/03_README.en.md](<코드 및 실행 방법/03_README.en.md>) · [한국어](<코드 및 실행 방법/03_README.md>) | Repository README (features, structure, install, API) |
| 4 | [코드 및 실행 방법/04_How_to_Run.pdf](<코드 및 실행 방법/04_How_to_Run.pdf>) · [한국어](<코드 및 실행 방법/04_실행_방법.pdf>) | From installation to loading the sample data and troubleshooting |
| 5 | [핵심 실행 기록/05_Key_Run_Records.pdf](<핵심 실행 기록/05_Key_Run_Records.pdf>) · [한국어](<핵심 실행 기록/05_핵심_실행기록.pdf>) | 10 run records (run 2, revise 1, reject 3, hold 3, dedupe 1) |
| 6 | [DeepAgents_Scope_Limitations.pdf](DeepAgents_Scope_Limitations.pdf) · [한국어](DeepAgents_구현범위_한계.pdf) | Steps performed by Deep Agents, what we reused vs. built, comparison with existing study tools, limitations |
| - | [핵심 실행 기록/records/](<핵심 실행 기록/records>) | The 10 run records as JSON. [records.py](<핵심 실행 기록/records.py>) re-checks them against the sample data and code |
| - | [코드 및 실행 방법/예제_데이터/sample_project/](<코드 및 실행 방법/예제_데이터/sample_project>) | Sample project made with a real LLM (plan, 2 lectures, quiz, grading, progress, 12 satellite and branch chapters) |
| - | [코드 및 실행 방법/소스코드_fd146d4.zip](<코드 및 실행 방법/소스코드_fd146d4.zip>) | Source code at the pinned commit |
| - | [submission.json](submission.json) | Requirement checklist, evidence per judging criterion, limitations (Korean and English) |

Folder names: `코드 및 실행 방법` = code and how to run, `핵심 실행 기록` = key run records, `시연 영상` = demo video, `예제_데이터` = sample data.

## Architecture

The Electron app starts the Python backend (`python -m backend.server`) on a free port and opens the window once it is ready. The study plan is built with Deep Agents; lectures, quizzes and grading afterwards are LLM calls with structured output.

![Architecture](<코드 및 실행 방법/architecture.en.svg>)

| Component | Role | File |
|---|---|---|
| Study planner | Deep Agents with 4 subagents: knowledge analysis → chapter design → resource search → review, producing the study plan (JSON) | `main.py` |
| LLM tasks | Lecture writing, scoring and rewriting; tutor; quiz generation and verification; grading; weakness analysis; supplementary lectures; satellites and branches | `backend/llm_tasks.py` |
| Local server | API; background jobs (dedupe, cancel, 15-minute limit); per-launch token check | `backend/server.py` |
| Storage | Projects, progress, per-concept mastery and weaknesses as JSON | `backend/store.py` |
| UI | Mission Control, New Expedition, planet map, lecture and tutor, quiz, collection | `renderer/`, `electron/` |

## Use of Deep Agents

A study plan has too many things to weigh for a single prompt, so the work is split across role-specific subagents and the main agent returns the result in a fixed schema. The finished plan is validated again by code.

```python
create_deep_agent(model,
    subagents=[knowledge-analyzer, chapter-builder, resource-researcher, curriculum-reviewer],
    response_format=StudyGraph)
```

| Feature | How it is used | Why |
|---|---|---|
| subagents | Knowledge analysis, chapter design, resource search and curriculum review are separate subagents | Keeps each role's prompt short; only the resource owner gets the search tool |
| tools | `search_learning_resources` (Tavily) | The model picks only from search results, so it cannot invent plausible addresses |
| response_format | Pydantic `StudyGraph` | JSON the UI and storage code can use directly |
| Validation and retry | Checks chapter ID format, duplicates, prerequisite IDs and cycles (networkx). On failure, asks again with the error attached (up to 3 times) | A prerequisite cycle would mean the next chapter never unlocks |

Deep Agents is used only for planning; the later steps are LLM calls in a fixed order. Scope and reasons are in [DeepAgents_Scope_Limitations.pdf](DeepAgents_Scope_Limitations.pdf).

## Flow

1. Input: current background knowledge and final learning goal
2. Study plan: through 4 subagents, 4–12 chapters with prerequisites and 2–5 real resources per chapter, then graph validation
3. Lecture: outline, then each section written separately. If the mean of 6 criteria (clarity, integrity, depth, practicality, pertinence, accuracy) or accuracy is below 8.0, it is rewritten with the feedback, up to twice
4. Quiz: 15 multiple-choice questions are generated, then a separate call solves them without the answers and drops questions with a wrong key, ambiguity, out-of-scope content or an obvious answer, leaving 10, plus 3 short-answer questions
5. Grading: code checks multiple choice against the key; the LLM grades short answers at 0–2 points. 70% or more passes and unlocks the next chapter
6. Weaknesses: wrong concepts accumulate per concept and feed later question generation, the tutor, and the “common mistakes” part of lectures. On a fail, a supplementary lecture is written per weakness
7. Follow-up: questions that come up while studying become satellites (1 chapter) or branches (2–4 chapters). Overlapping sections are skipped and missing prerequisites are inserted first

## How to run

Requires Python 3.10+, Node.js 20+, and OpenAI and Tavily API keys.

```sh
# Source: extract 코드 및 실행 방법/소스코드_fd146d4.zip, or
git clone https://github.com/parkjunsu3321/langchain_deepagent
cd langchain_deepagent && git checkout fd146d4

python -m venv .venv
.venv\Scripts\pip install -r requirements.txt      # macOS/Linux: .venv/bin/pip
npm install
# .env: OPENAI_API_KEY=..., TAVILY_API_KEY=..., MODEL=gpt-6-luna (optional)
npm start
```

**Checks without an API key**

```sh
# 15 LLM-free regression checks
.venv\Scripts\python tests\test_core.py

# Re-check the 10 run records against the sample data; records 8–10 (regrade rejection,
# duplicate request, access without token) are confirmed by actually calling the server code
.venv\Scripts\python "submission\핵심 실행 기록\records.py"
```

To see the screens without waiting for generation, copy `예제_데이터/sample_project` to `%APPDATA%\study-planner-app\data\projects\18bbd71a51` and start the app. Full steps are in [04_How_to_Run.pdf](<코드 및 실행 방법/04_How_to_Run.pdf>).

## Run records

Records 1–7 are real LLM run results kept in the sample data; records 8–10 are behaviors confirmed by calling the server code. Each JSON file holds the situation, decision, result and evidence file and path.

| Record | Type | Situation | Decision and result |
|---|---|---|---|
| [01-plan](<핵심 실행 기록/records/01-plan.json>) | Run | Background “knows CNN basics”, goal “understand and apply RNNs and LSTMs” | Separated 6 missing items; CNNs not retaught. 6 chapters, 18 hours, 11 resources, passed graph validation |
| [02-no-resource](<핵심 실행 기록/records/02-no-resource.json>) | Hold | Resource search for Ch. 6 | No usable search result, so 0 resources. No invented links |
| [03-rewrite](<핵심 실행 기록/records/03-rewrite.json>) | Revise | Draft of Ch. 2 “Relation between sequence input and target” | 7.0 → 8.17 → 8.33, rewritten twice |
| [04-keep](<핵심 실행 기록/records/04-keep.json>) | Hold | Draft of Ch. 1 “Input and output of sequence problems” | Passed at 8.6 on the first scoring; not rewritten |
| [05-drop-questions](<핵심 실행 기록/records/05-drop-questions.json>) | Reject | 15 quiz questions for Ch. 1 | Dropped 5 answerable from the choices alone; used 10 |
| [06-grade](<핵심 실행 기록/records/06-grade.json>) | Run | Ch. 1 quiz submission | Passed at 12/16 (75%); 4 weaknesses and mastery for 13 concepts recorded |
| [07-no-supplement](<핵심 실행 기록/records/07-no-supplement.json>) | Hold | Passed but with 4 weaknesses | Supplementary lectures only on a fail; weaknesses carried into later lectures and quizzes |
| [08-regrade-locked](<핵심 실행 기록/records/08-regrade-locked.json>) | Reject | Resubmitting a graded quiz | HTTP 409; retakes use new questions only |
| [09-dedupe](<핵심 실행 기록/records/09-dedupe.json>) | Dedupe | Clicking again during generation | Returns the job ID with the same key; no duplicate LLM calls |
| [10-auth](<핵심 실행 기록/records/10-auth.json>) | Reject | Another program calls the API without the token | HTTP 403; the app window (with token) gets 200 |

The JSON field values (situation, decision text) are in Korean, as stored by the app.

## Evidence per judging criterion

| Criterion | Points | Evidence |
|---|---|---|
| Real usefulness | 30 | From two input fields to plan, lecture, tutor, quiz and weakness review in one app. Plan, lectures, progress and weaknesses stay on the PC and resume next time. Questions that come up while studying become satellites and branches right away |
| Decision accuracy | 25 | Resource URLs only from search results (0 if none, record 02). Lecture sections scored on 6 criteria and rewritten (records 03, 04). A verification call separate from generation dropped 5 of 15 questions (record 05). Plan graph checked by code for cycles and IDs |
| Task completion | 20 | 4 Deep Agents subagents analyze → design → search → review and return structured output; up to 3 rebuilds on validation failure. After grading, pass/fail and unlocking the next chapter happen automatically |
| Personalization | 15 | Scope narrowed by background (CNNs only briefly connected, record 01). 5 skills rated 1–5. Per-concept mastery and weaknesses accumulate into later questions, the tutor, and “common mistakes” as real wrong answers |
| Control and traceability | 10 | Stores score per evaluation round (`quality.rounds`), question verification (`verify`) and full grading records. Graded quiz lock (409), reuse of duplicate requests, local API token (403), 15-minute limit and cancel |

## Reused assets and new work

- Reused: LangChain deepagents, langchain-openai, Tavily, FastAPI, Electron, vis-network, marked, DOMPurify, Python-Markdown, latex2mathml, networkx
- Built during the hackathon: all repository code (after the first commit on 2026-12-13), about 4,300 lines: planner `main.py` 443, LLM tasks 912, server 524, storage 205, UI 1,736, tests 277, etc.
- Reference papers: EduPlanner (arXiv:2504.05370), LLM Agents for Education (Findings of EMNLP 2025). What we applied is in Section 5 of the description

## Limitations

- Plan, lectures, questions and grading depend on model output. Verification is also an LLM, so not every error is filtered. In the sample grading, the weakness text names a different chosen answer (13×13×1) from the one recorded (26×26×8) (see record 06). Scores and right/wrong are computed by code and are not affected.
- The sample grading ran before the fix that numbers questions from 1 as on screen (commit `7cf2075`), so question numbers in the weakness text count from 0 (“question 3” is question 4 on screen). Current code numbers from 1.
- The sample data is 1 project and 1 grading. Learning effect has not been measured with people.
- Deep Agents is used only for planning; lectures, quizzes and grading follow a fixed order.
- Reproducing without an API key covers re-checking saved results and the LLM-free code paths. There is no replay of the full LLM flow.
- A plan takes a few minutes, a lecture or quiz 1–3 minutes. Rewriting and verification add calls.
- One PC, one user, file storage. No installer (exe). Needs an internet connection because the LLM is the OpenAI API.
- The app UI is Korean only. In the English video, the narration is synthesized speech and the screens remain in Korean.
- Cannot block DNS changes between checking an image address and connecting to it (DNS rebinding).
