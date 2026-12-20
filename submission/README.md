# Milky AI 제출 자료

**한국어** | [English](README.en.md)

목표만 정하면 공부 순서부터 복습까지 챙겨 주는 로컬 학습 에이전트입니다. 지금 아는 것과 목표를 입력하면 LangChain Deep Agents 가 커리큘럼을 짜고, 챕터마다 강의·튜터·퀴즈·약점 보충을 내 PC 에서 이어서 진행합니다.

팀명: **Ark** · 고정 커밋: `fd146d4`

> **대회 제출작.** 본 산출물은 LangChain KR(랭체인코리아)이 주최하고 AIFactory(인공지능팩토리)가 주관하는 “2026 LangChain Personal Agent Hackathon”에 제출하기 위해 작성했습니다.

| 항목 | 내용 |
|---|---|
| 대회 | [2026 LangChain Personal Agent Hackathon](https://aifactory.space/ko/competitions/9326) |
| 과제 | 랭체인 Deep Agents 로 한 사람의 업무·학습·생활을 돕는 개인 에이전트 구현 |
| 대회 주제 | “내가 매번 묻지 않아도 무엇을 해야 하는지 알아차리고, 실제로 도움이 되는 다음 단계까지 준비할 수 있는가?” |
| 대상 사용자 | 혼자 새 분야를 공부하는 사람 |
| 구현 내용 | 배경 지식에서 빠진 선행 지식을 찾아 챕터 순서를 정하고, 퀴즈 오답에서 약점을 누적해 다음 강의·문항·보충 강의에 반영 |

## 제출 자료

평가자가 읽는 순서대로 정리했습니다. 설명서, 영상, README, 실행 방법, 실행 기록, 구현 범위 문서는 영어판이 함께 있습니다.

| 순서 | 자료 | 내용 |
|---|---|---|
| 1 | [Milky AI 설명서.pdf](<Milky AI 설명서.pdf>) · [English](<Milky AI Description.pdf>) | 10쪽 설명서. 개요, 사용 전후, 구성, Deep Agents 활용, 참고 논문, 사용 예시, 판단 기록, 한계 |
| 2 | [시연 영상/Milky AI 시연영상.mp4](<시연 영상/Milky AI 시연영상.mp4>) · [English](<시연 영상/Milky AI Demo (EN).mp4>) | 시연 영상 2분 22초. 영어판은 같은 화면에 영어 음성 해설(Piper 로컬 음성 합성)과 영어 자막을 넣었고, 자막 파일 [.srt](<시연 영상/Milky AI Demo (EN).srt>) 도 함께 제출 |
| 3 | [코드 및 실행 방법/03_README.md](<코드 및 실행 방법/03_README.md>) · [English](<코드 및 실행 방법/03_README.en.md>) | 저장소 README(기능, 구조, 설치, API) |
| 4 | [코드 및 실행 방법/04_실행_방법.pdf](<코드 및 실행 방법/04_실행_방법.pdf>) · [English](<코드 및 실행 방법/04_How_to_Run.pdf>) | 설치부터 예제 데이터 불러오기, 문제 해결까지 |
| 5 | [핵심 실행 기록/05_핵심_실행기록.pdf](<핵심 실행 기록/05_핵심_실행기록.pdf>) · [English](<핵심 실행 기록/05_Key_Run_Records.pdf>) | 실행 기록 10건(실행 2, 수정 1, 거절 3, 보류 3, 중복 1) |
| 6 | [DeepAgents_구현범위_한계.pdf](DeepAgents_구현범위_한계.pdf) · [English](DeepAgents_Scope_Limitations.pdf) | Deep Agents 수행 단계, 가져다 쓴 것과 새로 구현한 것, 기존 학습 도우미 비교, 한계 |
| - | [핵심 실행 기록/records/](<핵심 실행 기록/records>) | 실행 기록 10건의 JSON. [records.py](<핵심 실행 기록/records.py>) 로 예제 데이터·코드와 다시 대조 |
| - | [코드 및 실행 방법/예제_데이터/sample_project/](<코드 및 실행 방법/예제_데이터/sample_project>) | 실제 LLM 으로 만든 예제 프로젝트(계획, 강의 2개, 퀴즈, 채점, 진도, 위성·갈래 12개) |
| - | [코드 및 실행 방법/소스코드_fd146d4.zip](<코드 및 실행 방법/소스코드_fd146d4.zip>) | 고정 커밋의 소스 코드 |
| - | [submission.json](submission.json) | 제출 요건 점검표, 평가 기준별 근거, 한계 |

## 서비스 구성

Electron 앱이 빈 포트에 Python 백엔드(`python -m backend.server`)를 띄우고, 준비되면 창을 엽니다. 학습 계획은 Deep Agents 로 만들고, 그 뒤의 강의·퀴즈·채점은 구조화 출력을 쓰는 LLM 호출로 처리합니다.

![아키텍처](<코드 및 실행 방법/architecture.svg>)

| 구성 요소 | 역할 | 파일 |
|---|---|---|
| 학습 플래너 | Deep Agents 와 서브에이전트 4개로 지식 분석 → 챕터 설계 → 자료 검색 → 검토를 거쳐 학습 계획(JSON) 생성 | `main.py` |
| LLM 작업 | 강의 작성·평가·재작성, 튜터, 퀴즈 출제·검증, 채점, 약점 분석, 보충 강의, 위성·갈래 | `backend/llm_tasks.py` |
| 로컬 서버 | API, 백그라운드 작업(중복 방지, 취소, 15분 제한), 실행마다 바뀌는 토큰 확인 | `backend/server.py` |
| 저장 | 프로젝트, 진도, 개념별 숙달, 약점을 JSON 으로 저장 | `backend/store.py` |
| 화면 | 관제 센터, 새 탐사, 행성 지도, 강의·튜터, 퀴즈, 컬렉션 | `renderer/`, `electron/` |

## Deep Agents 활용

학습 계획은 프롬프트 한 번으로 만들기에는 따져야 할 것이 많아서 역할별 서브에이전트에 나눠 맡기고, 메인 에이전트가 결과를 모아 정해진 스키마로 냅니다. 만들어진 계획은 코드로 한 번 더 검증합니다.

```python
create_deep_agent(model,
    subagents=[knowledge-analyzer, chapter-builder, resource-researcher, curriculum-reviewer],
    response_format=StudyGraph)
```

| 기능 | 적용 내용 | 이유 |
|---|---|---|
| subagents | 지식 분석, 챕터 설계, 자료 검색, 커리큘럼 검토를 각각 분리 | 역할별 프롬프트를 짧게 유지하고, 검색 도구는 자료 담당만 쓰게 함 |
| tools | `search_learning_resources`(Tavily) | 모델이 그럴듯한 주소를 지어내지 못하게 검색 결과에서만 고름 |
| response_format | Pydantic `StudyGraph` | 화면과 저장 코드가 바로 쓰는 JSON |
| 검증·재시도 | 챕터 ID 형식, 중복, 선수 ID, 순환(networkx) 검사. 실패하면 오류를 붙여 다시 요청(최대 3회) | 선수 관계가 순환하면 다음 챕터가 영영 열리지 않음 |

Deep Agents 는 계획 생성에만 쓰고, 그 뒤 단계는 고정된 순서의 LLM 호출입니다. 범위와 이유는 [DeepAgents_구현범위_한계.pdf](DeepAgents_구현범위_한계.pdf) 에 정리했습니다.

## 처리 절차

1. 입력: 현재 배경 지식, 최종 학습 목표
2. 학습 계획: 서브에이전트 4개를 거쳐 4~12챕터, 선수 관계, 챕터별 실제 자료 2~5개를 만들고 그래프 검증
3. 강의: 개요 후 섹션별 작성. 6개 기준(명확·완결·깊이·실용·적합·정확) 평균 또는 정확성이 8.0 미만이면 평가 의견을 넣어 최대 2번 다시 씀
4. 퀴즈: 객관식 15문항을 만든 뒤, 별도 호출이 정답을 모르는 상태로 풀어 보고 정답 불일치·모호·범위 밖·자명한 문항을 빼서 10문항 + 주관식 3문항
5. 채점: 객관식은 코드가 정답 대조, 주관식은 LLM 이 문항당 0~2점. 정답률 70% 이상이면 통과하고 다음 챕터가 열림
6. 약점: 틀린 개념을 개념별로 누적해 다음 출제·튜터·강의의 ‘자주 하는 실수’에 반영. 통과하지 못하면 약점별 보충 강의 생성
7. 이어 가기: 공부 중 궁금한 내용으로 위성(1챕터)·갈래(2~4챕터)를 추가. 겹치는 목차는 빼고 모자란 선행 지식은 먼저 넣음

## 실행 방법

Python 3.10 이상, Node.js 20 이상, OpenAI·Tavily API 키가 필요합니다.

```sh
# 소스: 코드 및 실행 방법/소스코드_fd146d4.zip 압축 해제, 또는
git clone https://github.com/parkjunsu3321/langchain_deepagent
cd langchain_deepagent && git checkout fd146d4

python -m venv .venv
.venv\Scripts\pip install -r requirements.txt      # macOS/Linux: .venv/bin/pip
npm install
# .env: OPENAI_API_KEY=..., TAVILY_API_KEY=..., MODEL=gpt-6-luna(선택)
npm start
```

**API 키 없이 확인하기**

```sh
# LLM 없이 도는 회귀 검사 15건
.venv\Scripts\python tests\test_core.py

# 실행 기록 10건을 예제 데이터와 대조하고, 8~10번(재채점 거절, 중복 요청, 토큰 없는 접근)은 서버 코드를 실제로 호출해 확인
.venv\Scripts\python "submission\핵심 실행 기록\records.py"
```

생성을 기다리지 않고 화면을 보려면 `예제_데이터/sample_project` 를 `%APPDATA%\study-planner-app\data\projects\18bbd71a51` 로 복사한 뒤 앱을 켭니다. 자세한 절차는 [04_실행_방법.pdf](<코드 및 실행 방법/04_실행_방법.pdf>) 에 있습니다.

## 실행 기록

1~7번은 예제 데이터에 남은 실제 LLM 실행 결과이고, 8~10번은 서버 코드를 호출해 확인한 동작입니다. 각 JSON 에는 상황, 판단, 결과, 근거 파일·경로가 들어 있습니다.

| 기록 | 구분 | 상황 | 판단과 결과 |
|---|---|---|---|
| [01-plan](<핵심 실행 기록/records/01-plan.json>) | 실행 | 배경 “CNN 기초는 앎”, 목표 “RNN·LSTM 이해와 적용” | 부족한 지식 6가지 분리, CNN 은 다시 가르치지 않음. 6챕터·18시간·자료 11개, 그래프 검증 통과 |
| [02-no-resource](<핵심 실행 기록/records/02-no-resource.json>) | 보류 | 6장 학습 자료 검색 | 쓸 만한 검색 결과가 없어 자료 0개. 링크를 지어내지 않음 |
| [03-rewrite](<핵심 실행 기록/records/03-rewrite.json>) | 수정 | 2장 ‘시퀀스 입력과 정답의 관계’ 초안 | 7.0 → 8.17 → 8.33, 2회 재작성 |
| [04-keep](<핵심 실행 기록/records/04-keep.json>) | 보류 | 1장 ‘시퀀스 문제의 입력과 출력’ 초안 | 첫 평가 8.6 으로 통과, 다시 쓰지 않음 |
| [05-drop-questions](<핵심 실행 기록/records/05-drop-questions.json>) | 거절 | 1장 퀴즈 15문항 출제 | 보기만 봐도 답이 보이는 5문항 제외, 10문항 사용 |
| [06-grade](<핵심 실행 기록/records/06-grade.json>) | 실행 | 1장 퀴즈 제출 | 12/16(75%) 통과, 약점 4개와 개념 13개 숙달 기록 |
| [07-no-supplement](<핵심 실행 기록/records/07-no-supplement.json>) | 보류 | 통과했지만 약점 4개 | 보충 강의는 미통과일 때만 생성. 약점은 다음 강의·퀴즈에 누적 |
| [08-regrade-locked](<핵심 실행 기록/records/08-regrade-locked.json>) | 거절 | 채점한 퀴즈를 다시 제출 | HTTP 409. 재응시는 새 문항으로만 |
| [09-dedupe](<핵심 실행 기록/records/09-dedupe.json>) | 중복 | 생성 중 버튼 재클릭 | 같은 키의 작업 ID 를 돌려줘 중복 LLM 호출 없음 |
| [10-auth](<핵심 실행 기록/records/10-auth.json>) | 거절 | 다른 프로그램이 토큰 없이 API 호출 | HTTP 403. 앱 창(토큰 있음)은 200 |

## 평가 기준별 근거

| 기준 | 배점 | 근거 |
|---|---|---|
| 실제 유용성 | 30 | 두 칸 입력으로 계획·강의·튜터·퀴즈·약점 보충까지 한 앱에서 진행. 계획·강의·진도·약점이 PC 에 남아 다음에 켜도 이어짐. 공부 중 궁금한 내용은 위성·갈래로 바로 추가 |
| 판단 정확성 | 25 | 자료 URL 은 검색 결과만 사용(없으면 0개, 기록 02). 강의 섹션 6기준 평가·재작성(기록 03, 04). 출제와 분리된 검증 호출로 15문항 중 5문항 제외(기록 05). 계획 그래프는 코드로 순환·ID 검사 |
| 작업 완수 | 20 | Deep Agents 서브에이전트 4개가 분석 → 설계 → 검색 → 검토 후 구조화 출력, 검증 실패 시 최대 3회 재생성. 채점 후 통과 판정과 다음 챕터 열기까지 자동 처리 |
| 개인화 | 15 | 배경 지식에 따라 범위를 줄임(CNN 은 짧게 연결, 기록 01). 역량 5개를 1~5 수준으로 평가. 개념별 숙달·약점을 누적해 다음 출제·튜터·강의의 ‘자주 하는 실수’에 실제 오답으로 반영 |
| 통제·추적 | 10 | 섹션별 평가 회차 점수(`quality.rounds`), 문항 검증 결과(`verify`), 채점 전체 기록을 저장. 채점한 퀴즈 잠금(409), 중복 요청 재사용, 로컬 API 토큰(403), 15분 시간 제한과 취소 |

## 기존 자산과 신규 구현 범위

- 가져다 쓴 것: LangChain deepagents, langchain-openai, Tavily, FastAPI, Electron, vis-network, marked, DOMPurify, Python-Markdown, latex2mathml, networkx
- 대회 기간 구현: 저장소 코드 전부(2026-12-13 첫 커밋 이후), 약 4,300줄. 플래너 `main.py` 443, LLM 작업 912, 서버 524, 저장 205, 화면 1,736, 테스트 277 등
- 참고 논문: EduPlanner(arXiv:2504.05370), LLM Agents for Education(Findings of EMNLP 2025). 반영 내용은 설명서 5장

## 한계

- 계획, 강의, 문항, 채점이 모델 응답에 의존합니다. 검증 단계도 LLM 이라 오류를 완전히 걸러 내지 못합니다. 예제 채점의 약점 설명은 실제 고른 답(26×26×8)과 다른 답(13×13×1)을 적었습니다(기록 06 참고). 점수와 정오 판정은 코드가 계산하므로 영향이 없습니다.
- 예제 채점은 문항 번호를 화면과 같게 1부터 넘기는 수정(커밋 `7cf2075`) 전에 실행되어, 약점 설명의 문항 번호가 0부터 셉니다(“문항 3”은 화면 4번). 현재 코드는 1부터 넘깁니다.
- 예제 데이터는 프로젝트 1개, 채점 1회입니다. 학습 효과를 사람 대상으로 측정하지 않았습니다.
- Deep Agents 는 계획 생성에만 쓰고, 강의·퀴즈·채점은 고정된 처리 순서입니다.
- API 키 없이 재현하는 것은 저장된 결과의 대조와 LLM 이 없는 코드 경로까지입니다. LLM 흐름 전체를 기록으로 재생하는 기능은 없습니다.
- 계획은 몇 분, 강의·퀴즈는 1~3분 걸립니다. 재작성과 검증으로 호출 수가 늘어납니다.
- 한 PC, 한 사용자, 파일 저장 기준입니다. 설치 파일(exe)은 없습니다. LLM 은 OpenAI API 를 쓰므로 인터넷 연결이 필요합니다.
- 이미지 주소 확인과 실제 접속 사이에 DNS 가 바뀌는 경우(DNS rebinding)는 막지 못합니다.
