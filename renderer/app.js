'use strict';
const $app = document.getElementById('app');
// 챕터 = 행성. COLORS: 배지 바탕(반투명), INK: 행성·글자 색
const COLORS = { locked: 'rgba(160,158,190,.16)', available: 'rgba(124,108,255,.22)', in_progress: 'rgba(255,159,90,.2)', completed: 'rgba(58,209,160,.2)' };
const INK = { locked: '#6f6d92', available: '#8f80ff', in_progress: '#ff9f5a', completed: '#3ad1a0' };
const LABELS = { locked: '미개척', available: '착륙 가능', in_progress: '탐사 중', completed: '정복 완료' };
let network = null;

// ---------------------------------------------------------------- 유틸
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}
// 배열을 펼치고 null/false를 걸러서 채운다.
function fill(el, ...nodes) {
  el.replaceChildren(...nodes.flat(Infinity).filter((n) => n != null && n !== false));
}
const md = (text) => DOMPurify.sanitize(marked.parse(text || ''));

async function api(path, opts = {}) {
  const r = await fetch('/api' + path, {
    headers: { 'Content-Type': 'application/json' }, ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!r.ok) {
    let msg = r.statusText;
    try { const j = await r.json(); msg = j.detail || msg; } catch (_) {}
    throw new Error(msg);
  }
  return r.json();
}

function overlay(msg, sub = '') {
  const o = document.getElementById('overlay');
  document.getElementById('overlay-msg').textContent = msg || '';
  document.getElementById('overlay-sub').textContent = sub;
  o.hidden = !msg;
}

// 백그라운드 작업이 끝날 때까지 폴링한다.
async function waitJob(start, msg, sub) {
  const t0 = Date.now();
  if (msg) overlay(msg, sub);
  try {
    const { job } = await start();
    for (;;) {
      await new Promise((r) => setTimeout(r, 1500));
      const j = await api('/jobs/' + job);
      if (j.status === 'done') return j.result;
      if (j.status === 'error') throw new Error(j.error);
      if (msg) overlay(msg, `${Math.round((Date.now() - t0) / 1000)}초 경과 · ${sub || ''}`);
    }
  } finally { if (msg) overlay(''); }
}

function fail(e) { overlay(''); alert('오류: ' + (e.message || e)); }

// ---------------------------------------------------------------- 홈
async function showHome() {
  if (network) { network.destroy(); network = null; }
  const projects = await api('/projects');
  const noKeys = new URLSearchParams(location.search).has('nokeys');
  setNav('home');
  const done = projects.reduce((n, p) => n + p.completed, 0);
  const total = projects.reduce((n, p) => n + p.chapters, 0);
  const recent = projects.find((p) => p.completed < p.chapters) || projects[0];
  const hour = new Date().getHours();
  const hello = hour < 12 ? '좋은 아침이에요' : hour < 18 ? '좋은 오후예요' : '좋은 저녁이에요';
  const pct = total ? Math.round((done / total) * 100) : 0;
  const stat = (emoji, tint, title, num, sub, onclick) =>
    h('div', { class: 'stat' + (onclick ? ' clickable' : ''), onclick },
      h('div', { class: 'chip', style: `background:var(${tint})` }, emoji),
      h('div', {}, h('div', { class: 'num' }, num), h('b', {}, title), h('div', { class: 'muted' }, sub)));

  $app.replaceChildren(h('div', { class: 'dash' },
    h('div', { class: 'dash-main' },
      h('section', { class: 'hero' },
        h('div', {},
          h('span', { class: 'hero-tag' }, '🛰️ 오늘의 탐사 일지'),
          h('h1', {}, `${hello}, 탐사 대원님!`),
          h('p', {}, recent ? `"${recent.title}" 탐사를 이어서 해 볼까요?` : '출발 지점과 목적지만 정하면 AI가 행성 항로를 그려 드려요.'),
          h('button', { class: 'hero-btn', onclick: recent ? () => showProject(recent.id) : showNew },
            recent ? '탐사 재개 →' : '새 탐사 출발 →')),
        h('div', { class: 'ring', style: `--p:${pct}` }, h('div', {}, h('b', {}, `${pct}%`), h('small', {}, '탐사 진도')))),
      noKeys && h('div', { class: 'warnbox' }, '.env에 OPENAI_API_KEY / TAVILY_API_KEY가 설정되지 않았습니다.'),
      h('div', { class: 'stats' },
        stat('🪐', '--plum-tint', '탐사 미션', projects.length, '개설된 항로', null),
        stat('🌍', '--green-tint', '정복한 행성', `${done}/${total}`, total ? `${pct}% 정복` : '출발 전', null),
        stat('🚀', '--orange-tint', '다음 목적지', recent ? `${recent.completed}/${recent.chapters}` : '—',
          recent ? recent.title : '새 탐사를 시작해 보세요',
          recent ? () => showProject(recent.id) : showNew)),
      h('h2', { class: 'sec-title' }, '🗺️ 탐사 미션 목록'),
      projects.length ? h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, h('th', {}, '미션'), h('th', {}, '목적지'), h('th', {}, '행성'), h('th', {}, '정복률'))),
        h('tbody', {}, projects.map((p) => h('tr', { onclick: () => showProject(p.id) },
          h('td', {}, h('b', {}, p.title)), h('td', { class: 'goal' }, p.goal),
          h('td', {}, `${p.completed} / ${p.chapters}`),
          h('td', {}, h('div', { class: 'bar' }, h('i', { style: `width:${(p.completed / p.chapters) * 100}%` })))))))
        : h('p', { class: 'muted' }, '아직 탐사 미션이 없습니다. 왼쪽 메뉴의 "새 탐사"에서 출발해 보세요.'))));
}

// ---------------------------------------------------------------- 새 학습
function showNew() {
  if (network) { network.destroy(); network = null; }
  setNav('new');
  const bg = h('textarea', { rows: 5, placeholder: '예) 파이썬 기초 문법은 알고, 통계는 대학 교양 수준. 딥러닝은 처음.' });
  const goal = h('textarea', { rows: 5, placeholder: '예) 3개월 안에 트랜스포머를 직접 구현하고 논문을 읽을 수 있게 되기' });
  const create = h('button', { class: 'primary', onclick: async () => {
    try {
      const r = await waitJob(
        () => api('/projects', { method: 'POST', body: { background: bg.value, goal: goal.value } }),
        '탐사 항로를 설계하는 중입니다', '출발 지점 정찰 → 행성 배치 → 보급품 탐색 → 최종 점검 (수 분 걸릴 수 있어요)');
      showProject(r.id);
    } catch (e) { fail(e); }
  } }, '🚀 항로 설계하기');

  $app.replaceChildren(h('div', { class: 'dash' },
    h('div', { class: 'dash-main' },
      h('h1', { class: 'page-title' }, '새 탐사 출발'),
      h('p', { class: 'muted page-sub' }, '지금 있는 곳(아는 것)과 가고 싶은 곳(목표)을 적으면 AI가 행성(챕터)을 잇는 탐사 항로를 그려 드려요.'),
      h('div', { class: 'new-grid' },
        h('div', { class: 'card new-form' },
          h('label', {}, '🛰️ 출발 지점 · 현재 배경 지식'), bg,
          h('label', {}, '🎯 목적지 · 최종 학습 목표'), goal,
          create),
        h('div', { class: 'card' },
          h('h3', {}, '항로는 이렇게 설계돼요'),
          h('ul', { class: 'timeline' }, [['1', '지식 분석', '출발 지점 정찰'], ['2', '챕터 설계', '행성 배치'], ['3', '자료 검색', '보급품 탐색'], ['4', '커리큘럼 검토', '항로 최종 점검']]
            .map(([st, tag, name]) => h('li', {}, h('span', { class: 'step' }, st), h('div', { class: 'ev' }, h('small', {}, tag), h('b', {}, name))))))))));
  bg.focus();
}

function setNav(on) {
  document.getElementById('nav-home').classList.toggle('on', on === 'home');
  document.getElementById('nav-new').classList.toggle('on', on === 'new');
}
document.getElementById('nav-home').addEventListener('click', () => showHome());
document.getElementById('nav-new').addEventListener('click', () => showNew());

// ---------------------------------------------------------------- 프로젝트(그래프)
async function showProject(pid, selectId) {
  setNav(null);
  let view;
  try { view = await api('/projects/' + pid); } catch (e) { return fail(e); }
  const plan = view.plan;
  const graph = h('div', { id: 'graph' });
  const side = h('div', { class: 'side' });

  $app.replaceChildren(
    h('div', { class: 'topbar' }, h('button', { onclick: showHome }, '← 관제 센터'),
      h('h1', {}, plan.title)),
    h('div', { class: 'legend' }, Object.entries(LABELS).map(([k, v]) =>
      h('span', {}, h('i', { style: `background:${INK[k]}` }), v)),
      h('span', {}, `정복 기준: 퀴즈 ${Math.round(view.pass_ratio * 100)}%`)),
    h('div', { class: 'proj-view' }, graph, side));

  const byId = Object.fromEntries(plan.chapters.map((c) => [c.id, c]));
  const nodes = new vis.DataSet(plan.chapters.map((c, i) => ({
    id: c.id, label: `${i + 1}. ${c.title}\n난이도 ${c.difficulty} · ${c.estimated_hours}h` +
      (c.attempts ? `\n최고 ${Math.round(c.best_ratio * 100)}%` : ''),
    shape: 'dot', size: 14 + c.difficulty * 4, widthConstraint: { maximum: 200 },
    color: { background: INK[c.status], border: 'rgba(255,255,255,.35)',
      highlight: { background: INK[c.status], border: '#ffffff' },
      hover: { background: INK[c.status], border: '#ffffff' } },
    borderWidth: 2, borderWidthSelected: 4,
    shadow: { enabled: c.status !== 'locked', color: INK[c.status], size: 26, x: 0, y: 0 },
    font: { color: c.status === 'locked' ? '#8f8db5' : '#ecebff', size: 13, face: '"Segoe UI", "Malgun Gothic", sans-serif', strokeWidth: 0, background: 'rgba(12,13,38,.9)' },
  })));
  const edges = new vis.DataSet(plan.chapters.flatMap((c) =>
    c.prerequisites.map((p) => ({ from: p, to: c.id, arrows: 'to' }))));
  network = new vis.Network(graph, { nodes, edges }, {
    layout: { hierarchical: { direction: 'UD', sortMethod: 'directed', levelSeparation: 165, nodeSpacing: 240 } },
    physics: false, interaction: { hover: true },
    edges: { color: { color: 'rgba(169,159,255,.4)', hover: '#a99fff', highlight: '#ffffff' }, width: 1.6, dashes: [5, 7], smooth: { type: 'cubicBezier' } },
  });

  const select = (id) => {
    const c = byId[id];
    side.replaceChildren(
      h('span', { class: 'badge', style: `background:${COLORS[c.status]};color:${INK[c.status]}` }, '● ' + LABELS[c.status]),
      h('h2', {}, c.title), h('p', {}, c.description),
      h('p', { class: 'muted' }, `난이도 ${c.difficulty}/5 · 약 ${c.estimated_hours}시간` +
        (c.attempts ? ` · 시도 ${c.attempts}회 · 최고 ${Math.round(c.best_ratio * 100)}%` : '')),
      c.prerequisites.length ? h('p', {}, '🛸 경유 행성: ', c.prerequisites.map((p) => byId[p]?.title).join(', ')) : h('p', { class: 'muted' }, '🛸 첫 번째 착륙지'),
      h('h4', {}, '세부 목차'), h('ul', {}, c.sections.map((s) => h('li', {}, s.title))),
      h('h4', {}, '완료 기준'), h('ul', {}, c.completion_criteria.map((s) => h('li', {}, s))),
      h('button', { class: 'primary', disabled: c.status === 'locked',
        onclick: () => showLearn(pid, c.id) },
        c.status === 'locked' ? '경유 행성을 먼저 정복하세요' : c.attempts ? '🚀 탐사 이어가기' : '🚀 착륙해서 학습 시작'));
  };
  network.on('click', (p) => { if (p.nodes[0]) select(p.nodes[0]); });
  const first = selectId || plan.chapters.find((c) => c.status !== 'completed' && c.status !== 'locked')?.id || plan.chapters[0].id;
  network.selectNodes([first]); select(first);
}

// ---------------------------------------------------------------- 학습 화면
async function showLearn(pid, cid, tab = 'lecture') {
  setNav(null);
  if (network) { network.destroy(); network = null; }
  let view;
  try { view = await api('/projects/' + pid); } catch (e) { return fail(e); }
  const c = view.plan.chapters.find((x) => x.id === cid);

  if (!c.has_lecture) {
    try {
      await waitJob(() => api(`/projects/${pid}/chapters/${cid}/lecture`, { method: 'POST' }),
        '강의 자료를 만드는 중입니다', '서적·강의 검색 → HTML 강의 작성');
    } catch (e) { fail(e); return showProject(pid, cid); }
  }

  const body = h('div', { class: 'learn' });
  const tabs = h('div', { class: 'tabs' },
    h('button', { class: tab === 'lecture' ? 'on' : '', onclick: () => showLearn(pid, cid, 'lecture') }, '📖 강의'),
    h('button', { class: tab === 'quiz' ? 'on' : '', onclick: () => showLearn(pid, cid, 'quiz') }, '📝 테스트'));
  $app.replaceChildren(
    h('div', { class: 'topbar' },
      h('button', { onclick: () => showProject(pid, cid) }, '← 그래프'),
      h('h1', {}, c.title), tabs,
      h('button', { title: '강의 다시 생성', onclick: async () => {
        if (!confirm('강의 자료를 새로 생성할까요?')) return;
        try {
          await waitJob(() => api(`/projects/${pid}/chapters/${cid}/lecture?force=true`, { method: 'POST' }), '강의 자료를 다시 만드는 중입니다');
          showLearn(pid, cid, tab);
        } catch (e) { fail(e); }
      } }, '↻')),
    body);
  if (tab === 'lecture') lectureTab(body, pid, c); else quizTab(body, pid, c, view);
}

function lectureTab(body, pid, c) {
  body.append(h('iframe', { src: `/api/projects/${pid}/chapters/${c.id}/lecture.html`,
    sandbox: 'allow-popups allow-popups-to-escape-sandbox' }));
  const history = [];
  const log = h('div', { class: 'log' }, h('div', { class: 'msg bot' }, '읽다가 모르는 부분을 물어보세요. 강의 내용을 바탕으로 설명해 드릴게요.'));
  const input = h('input', { type: 'text', placeholder: '질문을 입력하세요' });
  const send = h('button', { class: 'primary', type: 'submit' }, '전송');
  const panel = h('div', { class: 'chat', hidden: true },
    h('div', { class: 'topbar' }, h('h1', {}, '🤖 AI 튜터'),
      h('button', { onclick: () => toggle(false) }, '✕')),
    log,
    h('form', { onsubmit: async (ev) => {
      ev.preventDefault();
      const text = input.value.trim(); if (!text) return;
      input.value = ''; send.disabled = true;
      log.append(h('div', { class: 'msg user' }, text));
      const wait = h('div', { class: 'msg bot muted' }, '생각 중…'); log.append(wait);
      log.scrollTop = log.scrollHeight;
      try {
        const r = await waitJob(() => api(`/projects/${pid}/chapters/${c.id}/chat`,
          { method: 'POST', body: { message: text, history } }));
        history.push({ role: 'user', content: text }, { role: 'assistant', content: r.reply });
        wait.className = 'msg bot'; wait.innerHTML = md(r.reply);
      } catch (e) { wait.className = 'msg bot err'; wait.textContent = '오류: ' + e.message; }
      send.disabled = false; log.scrollTop = log.scrollHeight; input.focus();
    } }, input, send));
  const fab = h('button', { class: 'primary fab', onclick: () => toggle(true) }, '🤖 모르는 부분 질문');
  function toggle(open) { panel.hidden = !open; fab.hidden = open; if (open) input.focus(); }
  body.append(panel, fab);
}

// ---------------------------------------------------------------- 테스트
async function quizTab(body, pid, c, view) {
  const pane = h('div', { class: 'pane' });
  body.append(pane);
  const base = `/projects/${pid}/chapters/${c.id}`;

  const generate = async () => {
    try {
      const q = await waitJob(() => api(base + '/quiz', { method: 'POST' }),
        '테스트 문제를 만드는 중입니다', `객관식 10 + 주관식 3${c.attempts ? ' · 약점 반영' : ''}`);
      renderQuiz(q);
    } catch (e) { fail(e); }
  };

  function renderQuiz(q) {
    const mcqAns = new Array(q.multiple_choice.length).fill(null);
    const shortAns = q.short_answer.map(() => '');
    fill(pane, 
      h('h2', {}, `${c.title} 테스트`),
      h('p', { class: 'muted' }, `객관식 ${q.multiple_choice.length}문항(각 1점) + 주관식 ${q.short_answer.length}문항(각 2점) · 통과 ${Math.round(view.pass_ratio * 100)}%`),
      q.multiple_choice.map((m, i) => h('div', { class: 'q' },
        h('h4', {}, `${i + 1}. ${m.question}`),
        m.choices.map((ch, j) => h('label', { class: 'choice' },
          h('input', { type: 'radio', name: 'm' + i, onchange: () => { mcqAns[i] = j; } }), ' ', ch)))),
      h('h3', {}, '주관식'),
      q.short_answer.map((s, i) => h('div', { class: 'q' },
        h('h4', {}, `${q.multiple_choice.length + i + 1}. ${s.question}`),
        h('textarea', { oninput: (e) => { shortAns[i] = e.target.value; } }))),
      h('button', { class: 'primary', onclick: async () => {
        const blank = mcqAns.filter((a) => a == null).length;
        if (blank && !confirm(`객관식 ${blank}문항이 비어 있습니다. 제출할까요?`)) return;
        try {
          const r = await waitJob(() => api(base + '/grade', { method: 'POST',
            body: { quiz_id: q.id, mcq: mcqAns, short: shortAns } }), '채점하고 약점을 분석하는 중입니다');
          renderResult(r);
        } catch (e) { fail(e); }
      } }, '제출하고 채점받기'));
    pane.scrollTop = 0;
  }

  function renderResult(r) {
    const pct = Math.round(r.ratio * 100);
    const fb = r.feedback;
    const next = view.plan.chapters.filter((x) => x.prerequisites.includes(c.id));
    fill(pane, 
      h('div', { class: 'card' },
        h('div', { class: 'score', style: `color:${r.passed ? 'var(--ok)' : 'var(--bad)'}` }, `${r.score} / ${r.max_score} (${pct}%)`),
        h('b', {}, r.passed ? '🎉 통과! 이 챕터를 완료했습니다.' : `아직 통과 기준(${Math.round(view.pass_ratio * 100)}%)에 못 미쳤어요.`),
        h('p', {}, fb.summary)),
      fb.weaknesses.length ? h('div', {},
        h('h3', {}, '🔎 발견된 지식의 허점'),
        fb.weaknesses.map((w) => h('div', { class: 'weak' },
          h('b', {}, w.concept), h('div', { class: 'muted' }, w.evidence),
          h('div', {}, '👉 ' + w.study_suggestion)))) : null,
      fb.next_steps.length ? h('div', {}, h('h3', {}, '다음 단계'), h('ul', {}, fb.next_steps.map((s) => h('li', {}, s)))) : null,
      h('div', { style: 'display:flex;gap:10px;margin:16px 0;flex-wrap:wrap' },
        h('button', { onclick: () => showLearn(pid, c.id, 'lecture') }, '📖 강의 복습'),
        h('button', { class: r.passed ? '' : 'primary', onclick: generate },
          fb.weaknesses.length ? '🔁 약점 기반 새 문제 풀기' : '🔁 새 문제 풀기'),
        r.passed && h('button', { class: 'primary', onclick: () => showProject(pid, next[0]?.id || c.id) },
          next.length ? '다음 챕터로 →' : '그래프로 돌아가기')),
      h('h3', {}, '문항별 결과'),
      r.mcq.map((m) => h('div', { class: 'q' },
        h('h4', {}, `${m.index + 1}. ${m.correct ? '✅' : '❌'} ${m.question}`),
        m.choices.map((ch, j) => h('div', { class: 'choice ' + (j === m.answer_index ? 'right' : j === m.chosen ? 'wrong' : '') }, ch)),
        h('div', { class: 'muted' }, '해설: ' + m.explanation))),
      r.short.map((s) => h('div', { class: 'q' },
        h('h4', {}, `${r.mcq.length + s.index + 1}. (${s.score}/2점) ${s.question}`),
        h('div', {}, h('b', {}, '내 답: '), s.student_answer || '(빈 답)'),
        h('div', {}, h('b', {}, '모범 답안: '), s.model_answer),
        h('div', { class: 'muted' }, s.comment))));
    pane.scrollTop = 0;
  }

  // 진행 중인 퀴즈가 있으면 이어서, 없으면 시작 화면
  let existing = null;
  try { existing = await api(base + '/quiz'); } catch (_) {}
  fill(pane, 
    h('h2', {}, `${c.title} 테스트`),
    h('p', {}, '강의를 충분히 읽었다면 테스트를 시작하세요. 틀린 문제를 분석해 부족한 부분을 알려드립니다.'),
    h('div', { style: 'display:flex;gap:10px' },
      h('button', { class: 'primary', onclick: generate }, c.attempts ? '약점 기반 새 문제 생성' : '테스트 시작'),
      existing && h('button', { onclick: () => renderQuiz(existing) }, '직전 문제 이어 풀기')));
}

showHome().catch(fail);
