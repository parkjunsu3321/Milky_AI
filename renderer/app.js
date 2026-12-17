'use strict';
const $app = document.getElementById('app');
// 챕터 = 행성. COLORS: 배지 바탕(반투명), INK: 행성·글자 색
const COLORS = { locked: 'rgba(160,158,190,.16)', available: 'rgba(124,108,255,.22)', in_progress: 'rgba(255,159,90,.2)', completed: 'rgba(58,209,160,.2)' };
const INK = { locked: '#6f6d92', available: '#8f80ff', in_progress: '#ff9f5a', completed: '#3ad1a0' };
const LABELS = { locked: '미개척', available: '착륙 가능', in_progress: '탐사 중', completed: '정복 완료' };
let network = null;
const tried = new Set(); // 이름 짓기를 이미 시도한 프로젝트

// ---------------------------------------------------------------- 우주 이름·행성 그림
const galaxyOf = (p) => p.galaxy || p.title.replace(/\s*(학습\s*)?(커리큘럼|로드맵|과정|계획|플랜)\s*$/, '') + ' 은하';
const planetOf = (c) => c.planet || c.title;
const esc = (t) => String(t).replace(/[<>&]/g, (m) => ({ '<': '‹', '>': '›', '&': '＆' }[m]));
// 상태별 행성 색 [밝은 면, 본색, 그림자]
const TONES = { locked: ['#8d8aa8', '#4a4868', '#24233a'], available: ['#d6d0ff', '#7c6cff', '#2e2384'],
  in_progress: ['#ffe0c2', '#ff8d4a', '#8a2f1c'], completed: ['#c9fff0', '#2fc495', '#0d5a4a'] };
const MODELS = ['rocky', 'ringed', 'banded', 'moons', 'ice']; // 단계(깊이)마다 다른 모형

// 단계 = 선행 행성으로부터의 깊이. 단계마다 행성 모형이 달라진다.
function stagesOf(chapters) {
  const byId = Object.fromEntries(chapters.map((c) => [c.id, c]));
  const stage = {};
  const depth = (id) => stage[id] ??= byId[id].prerequisites.length
    ? 1 + Math.max(...byId[id].prerequisites.map((p) => (byId[p] ? depth(p) : 0))) : 0;
  chapters.forEach((c) => depth(c.id));
  return stage;
}

// 단계마다 모형이 바뀌는 행성 SVG. selected면 궤도 후광을 두른다.
function planetImage(c, stage, selected) {
  const [lt, base, dk] = TONES[c.status];
  const model = MODELS[stage % MODELS.length];
  const ringBack = `<ellipse cx="100" cy="100" rx="92" ry="22" fill="none" stroke="${lt}" stroke-opacity=".45" stroke-width="7" transform="rotate(-20 100 100)"/>`;
  const ringFront = `<path d="M8 100 A92 22 0 0 0 192 100" fill="none" stroke="${lt}" stroke-opacity=".9" stroke-width="7" transform="rotate(-20 100 100)"/>`;
  const extra = {
    rocky: `<circle cx="80" cy="85" r="10" fill="${dk}" opacity=".35"/><circle cx="118" cy="120" r="14" fill="${dk}" opacity=".3"/><circle cx="120" cy="78" r="6" fill="${dk}" opacity=".35"/><circle cx="84" cy="124" r="5" fill="${dk}" opacity=".3"/>`,
    ringed: '',
    banded: `<g clip-path="url(#c)" opacity=".35"><rect x="30" y="72" width="140" height="9" fill="${lt}"/><rect x="30" y="94" width="140" height="13" fill="${dk}"/><rect x="30" y="118" width="140" height="7" fill="${lt}"/></g>`,
    moons: `<circle cx="170" cy="48" r="11" fill="${lt}"/><circle cx="34" cy="150" r="7" fill="${lt}" opacity=".85"/><ellipse cx="100" cy="100" rx="82" ry="82" fill="none" stroke="${lt}" stroke-opacity=".25" stroke-dasharray="3 6"/>`,
    ice: `<ellipse cx="100" cy="52" rx="30" ry="10" fill="#ffffff" opacity=".75" clip-path="url(#c)"/><circle cx="100" cy="100" r="62" fill="none" stroke="${lt}" stroke-opacity=".35" stroke-width="6"/>`,
  }[model];
  const halo = selected ? '<circle cx="100" cy="100" r="96" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="6 6"/>' : '';
  // 정복한 행성: 꼭대기에 깃발을 꽂고 오른쪽 아래에 체크 배지
  const conquered = c.status === 'completed'
    ? `<line x1="100" y1="46" x2="100" y2="4" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M102 6 L140 16 L102 27 Z" fill="#ffd166"/>
<circle cx="152" cy="150" r="24" fill="#1fb985" stroke="#0b0d24" stroke-width="5"/><path d="M140 150 L149 159 L165 141" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`
    : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
<defs><radialGradient id="g" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="${lt}"/><stop offset=".5" stop-color="${base}"/><stop offset="1" stop-color="${dk}"/></radialGradient>
<radialGradient id="a" r="50%"><stop offset=".55" stop-color="${base}" stop-opacity=".45"/><stop offset="1" stop-color="${base}" stop-opacity="0"/></radialGradient>
<clipPath id="c"><circle cx="100" cy="100" r="56"/></clipPath></defs>
${c.status === 'locked' ? '' : '<circle cx="100" cy="100" r="80" fill="url(#a)"/>'}${halo}
${model === 'ringed' ? ringBack : ''}<circle cx="100" cy="100" r="56" fill="url(#g)"/>${extra}${model === 'ringed' ? ringFront : ''}${conquered}</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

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
// 짧은 글(문항·보기·약점 카드)의 `코드`만 <code>로. 나머지는 글자 그대로라 HTML이 섞여도 안전하다.
const inline = (t) => String(t ?? '').split(/`([^`\n]+)`/).map((x, i) => (i % 2 ? h('code', {}, x) : x));
// 문항 글: ```코드``` 블록은 <pre>로(가로로 잘리지 않게 스크롤), 나머지 줄바꿈은 살린다.
const qtext = (t) => String(t ?? '').split(/```[\w+-]*\n?([\s\S]*?)```/)
  .map((x, i) => (i % 2 ? h('pre', { class: 'qcode' }, x.replace(/\n$/, '')) : h('span', { class: 'qline' }, inline(x.trim()))));
// 코드가 있거나 긴 문항은 한 페이지에 혼자 둔다
const longQ = (t) => /```/.test(t) || t.split('\n').length > 5 || t.length > 320;
const NARROW = matchMedia('(max-width: 980px)');
// 검토 문항을 페이지로 나눈다: 같은 섹션의 연속 객관식은 2~3개씩, 주관식·긴 문항·좁은 화면은 1개씩.
function quizPages(items, multi) {
  const pages = [];
  let run = [];
  const flush = () => { // 4개면 3+1이 아니라 2+2처럼 고르게 나눈다
    const k = Math.ceil(run.length / 3);
    for (let j = 0; j < k; j++) pages.push(run.slice(Math.round((j * run.length) / k), Math.round(((j + 1) * run.length) / k)));
    run = [];
  };
  items.forEach((it, i) => {
    const solo = !multi || it.kind === 'short' || longQ(it.question);
    if (run.length && (solo || items[run[0]].section !== it.section)) flush();
    if (solo) pages.push([i]); else run.push(i);
  });
  flush();
  return pages;
}
const saved = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (_) { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
// 검토 문항 글자 크기(14~24px). 앱 전체에 저장해 둔다
const setQfs = (d = 0) => { const v = Math.min(24, Math.max(14, saved('qfs', 16) + d)); save('qfs', v); document.documentElement.style.setProperty('--qfs', v + 'px'); };
setQfs();

async function api(path, opts = {}) {
  let r;
  try {
    r = await fetch('/api' + path, {
      headers: { 'Content-Type': 'application/json' }, ...opts,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch (_) { throw new Error('관제 서버에 연결할 수 없습니다. 앱(서버)이 켜져 있는지 확인해 주세요.'); }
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

// 화면 가림 대기(오버레이·장면) 중이면 취소 함수가 들어 있다. 취소 버튼·Esc가 부른다.
let cancelWait = null;
const CANCELLED = '취소함';
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && cancelWait) cancelWait(); });
document.getElementById('overlay-cancel').addEventListener('click', () => cancelWait?.());

// 백그라운드 작업이 끝날 때까지 폴링한다. msg가 있으면(화면을 가리면) 취소할 수 있다.
// resume이 있으면 새로고침 뒤에도 이어서 기다리도록 localStorage에 남긴다.
async function waitJob(start, msg, sub, resume) {
  const t0 = Date.now();
  let stop = null;
  const blocking = msg || resume;
  if (msg) overlay(msg, sub);
  if (blocking) cancelWait = () => stop?.();
  document.getElementById('overlay-cancel').hidden = !msg;
  try {
    const { job } = await start();
    if (resume?.kind) save('pendingJob', { ...resume, job });
    const stopped = new Promise((_, no) => { stop = () => { api('/jobs/' + job, { method: 'DELETE' }).catch(() => {}); no(new Error(CANCELLED)); }; });
    stopped.catch(() => {}); // 처리는 아래 race가 한다
    for (;;) {
      await Promise.race([new Promise((r) => setTimeout(r, 1500)), stopped]);
      const j = await api('/jobs/' + job);
      if (j.status === 'done') return j.result;
      if (j.status === 'error') throw new Error(j.error);
      if (msg) overlay(msg, `${Math.round((Date.now() - t0) / 1000)}초 경과${sub ? ' · ' + sub : ''}`);
    }
  } finally {
    if (msg) overlay('');
    if (blocking) { cancelWait = null; if (resume?.kind) localStorage.removeItem('pendingJob'); }
  }
}

// 오류는 화면 아래 알림(토스트)으로. 사용자가 취소한 것은 알리지 않는다.
function toast(text, kind = 'err') {
  const t = h('div', { class: 'toast ' + kind, role: 'alert', onclick: () => t.remove() }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), kind === 'err' ? 8000 : 5000);
}
function fail(e) { overlay(''); if ((e.message || e) !== CANCELLED) toast('⚠️ ' + (e.message || e)); }

// 오래 걸리는 작업 동안 anim.js 장면(routeSearch·surveyScene)을 띄우고 경과 시간을 보여 준다.
// 장면이 없으면 기본 로딩 화면으로 대신한다. dest: 새로고침 뒤 이어 기다린 다음 갈 곳({kind, pid, cid}).
async function waitScene(sceneName, opts, start, msg, sub, dest) {
  const scene = window[sceneName];
  const resume = dest && { ...dest, sceneName, opts, msg, sub };
  if (!scene) return waitJob(start, msg, sub, resume);
  scene.start(opts);
  scene.setText(msg, sub);
  document.querySelector('.route-layout, .survey-layout')?.append(
    h('button', { class: 'scene-cancel', onclick: () => cancelWait?.() }, '✕ 기다리지 않고 돌아가기 (Esc)'));
  const t0 = Date.now();
  const tick = setInterval(() => {
    const el = document.querySelector('.route-elapsed, .survey-elapsed');
    if (el) el.textContent = `${Math.round((Date.now() - t0) / 1000)}초 경과`;
  }, 1000);
  try { return await waitJob(start, '', '', resume || {}); } finally { clearInterval(tick); scene.stop(); }
}

const LECTURE_STAGES = ['행성 자료 검색 중', '섹션별 탐사 기록 작성 중', '기록 검토·보완 중', '마무리 점검 중'];
const QUIZ_STAGES = ['탐사 기록 다시 읽는 중', '검토 문항 작성 중', '정답·난이도 검증 중', '쉬운 문항부터 정렬 중'];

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
          h('p', {}, recent ? `"${galaxyOf(recent)}" 탐사를 이어서 해 볼까요?` : '출발 지점과 목적지만 정하면 AI가 행성 항로를 그려 드려요.'),
          h('button', { class: 'hero-btn', onclick: recent ? () => showProject(recent.id) : showNew },
            recent ? '탐사 재개 →' : '새 탐사 출발 →')),
        h('div', { class: 'ring', style: `--p:${pct}` }, h('div', {}, h('b', {}, `${pct}%`), h('small', {}, '탐사 진도')))),
      noKeys && h('div', { class: 'warnbox' }, '.env에 OPENAI_API_KEY / TAVILY_API_KEY가 설정되지 않았습니다.'),
      h('div', { class: 'stats' },
        stat('🪐', '--plum-tint', '탐사 미션', projects.length, '개설된 항로', null),
        stat('🌍', '--green-tint', '정복한 행성', `${done}/${total}`, total ? `${pct}% 정복` : '출발 전', null),
        stat('🚀', '--orange-tint', '다음 목적지', recent ? `${recent.completed}/${recent.chapters}` : '—',
          recent ? galaxyOf(recent) : '새 탐사를 시작해 보세요',
          recent ? () => showProject(recent.id) : showNew)),
      h('h2', { class: 'sec-title' }, '🗺️ 탐사 미션 목록'),
      projects.length ? h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, h('th', {}, '은하'), h('th', {}, '🎯 목적지'), h('th', {}, '📍 현재 상태'), h('th', {}, '행성'), h('th', {}, '정복률'), h('th', {}))),
        h('tbody', {}, projects.map((p) => h('tr', { onclick: () => showProject(p.id) },
          h('td', {}, h('b', {}, '🌌 ' + galaxyOf(p)), h('div', { class: 'muted small' }, p.title)),
          h('td', {}, h('b', {}, '🪐 ' + p.destination.planet), h('div', { class: 'muted small' }, p.destination.title)),
          h('td', {}, p.current
            ? [h('span', { class: 'badge', style: `background:${COLORS[p.current.status]};color:${INK[p.current.status]}` }, '● ' + LABELS[p.current.status]),
              h('div', { class: 'small' }, h('b', {}, p.current.planet), h('span', { class: 'muted' }, ` · ${p.current.title}`))]
            : h('span', { class: 'badge', style: `background:${COLORS.completed};color:${INK.completed}` }, '🏆 은하 정복')),
          h('td', {}, `${p.completed} / ${p.chapters}`),
          h('td', {}, h('div', { class: 'bar' }, h('i', { style: `width:${(p.completed / p.chapters) * 100}%` }))),
          h('td', {}, h('button', { class: 'del', title: '삭제', onclick: async (ev) => {
            ev.stopPropagation();
            if (!confirm(`"${galaxyOf(p)}" 탐사를 삭제할까요?\n탐사 기록·검토 결과·진도가 모두 지워지고 되돌릴 수 없습니다.`)) return;
            try { await api('/projects/' + p.id, { method: 'DELETE' }); await showHome(); } catch (e) { fail(e); }
          } }, '🗑'))))))
        : h('p', { class: 'muted' }, '아직 탐사 미션이 없습니다. 왼쪽 메뉴의 "새 탐사"에서 출발해 보세요.'))));
}

// ---------------------------------------------------------------- 새 학습
// prefill: 은하를 이어 갈 때 {background, goal}. 배운 내용이 배경에 들어가 겹치는 기초는 건너뛴다.
function showNew(prefill) {
  if (network) { network.destroy(); network = null; }
  setNav('new');
  const bg = h('textarea', { rows: 5, placeholder: '예) 파이썬 기초 문법은 알고, 통계는 대학 교양 수준. 딥러닝은 처음.' });
  const goal = h('textarea', { rows: 5, placeholder: '예) 3개월 안에 트랜스포머를 직접 구현하고 논문을 읽을 수 있게 되기' });
  if (typeof prefill?.background === 'string') { bg.value = prefill.background; goal.value = prefill.goal || ''; }
  const create = h('button', { class: 'primary', onclick: async () => {
    try {
      const r = await waitScene('routeSearch', undefined,
        () => api('/projects', { method: 'POST', body: { background: bg.value, goal: goal.value } }),
        '탐사 항로를 설계하는 중입니다', '2분쯤 걸려요 · 같은 내용으로 다시 눌러도 새로 만들지 않고 이어서 기다려요', { kind: 'plan' });
      if (r.id) showProject(r.id);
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
  (prefill?.goal ? create : bg).focus();
}

function setNav(on) {
  document.getElementById('nav-home').classList.toggle('on', on === 'home');
  document.getElementById('nav-new').classList.toggle('on', on === 'new');
  document.getElementById('nav-collection').classList.toggle('on', on === 'collection');
}
document.getElementById('nav-home').addEventListener('click', () => showHome().catch(fail));
document.getElementById('nav-new').addEventListener('click', () => showNew());
document.getElementById('nav-collection').addEventListener('click', () => showCollection().catch(fail));
document.getElementById('nav-help').addEventListener('click', () => showGuide());

// ---------------------------------------------------------------- 사용 방법(처음 켜면 한 번 자동으로)
const GUIDE = [
  ['🚀', '새 탐사 출발', '왼쪽 "새 탐사"에서 지금 아는 것(출발 지점)과 이루고 싶은 목표(목적지)를 적고 "항로 설계하기"를 누르세요. AI가 2분쯤 걸려 챕터(행성)를 잇는 커리큘럼(은하)을 만들어요.'],
  ['🪐', '행성 지도', '은하를 열면 행성 지도가 나와요. 행성을 누르면 오른쪽에 세부 목차가 보이고 "착륙하기"로 공부를 시작해요. 앞 행성을 정복해야 다음 행성이 열려요.'],
  ['📜', '탐사 기록 읽기', '착륙하면 AI가 그 챕터의 강의(탐사 기록)를 써 줘요. 막히면 오른쪽 아래 "관제 AI 호출"로 질문하세요. 더 궁금한 말은 드래그해서 위성 행성으로 따로 공부할 수 있어요.'],
  ['🔭', '탐사 내용 검토', '다 읽었으면 위쪽 "탐사 내용 검토" 탭에서 퀴즈를 풀어요. 70% 이상이면 행성 정복! 틀린 곳은 약점 분석과 보충 기록으로 돌아와요.'],
  ['🏅', '컬렉션', '정복한 행성과 은하가 뱃지로 쌓여요. 진도는 "관제 센터"에서 한눈에 볼 수 있어요.'],
];
function showGuide() {
  save('guideSeen', true);
  const close = () => box.remove();
  const box = h('div', { class: 'guide', onclick: (e) => { if (e.target === box) close(); } },
    h('div', { class: 'guide-card' },
      h('h2', {}, '🛰️ 학습 탐사대 사용 방법'),
      h('ol', {}, GUIDE.map(([icon, title, text]) => h('li', {}, h('span', { class: 'gi' }, icon), h('div', {}, h('b', {}, title), h('p', {}, text))))),
      h('p', { class: 'muted small' }, '이 안내는 왼쪽 메뉴 "❓ 사용 방법"에서 다시 볼 수 있어요.'),
      h('button', { class: 'primary', onclick: close }, '시작하기')));
  document.body.append(box);
}

// ---------------------------------------------------------------- 컬렉션
// 정복한 행성(퀴즈 통과)과 모든 행성을 정복한 은하를 뱃지로 모아 보여 준다.
async function showCollection() {
  if (network) { network.destroy(); network = null; }
  setNav('collection');
  let views;
  try { views = await Promise.all((await api('/projects')).map((p) => api('/projects/' + p.id))); } catch (e) { return fail(e); }
  const all = views.flatMap((v) => v.plan.chapters);
  const got = all.filter((c) => c.status === 'completed').length;
  const galaxies = views.filter((v) => v.plan.chapters.every((c) => c.status === 'completed')).length;

  const galaxyBadge = (v) => {
    const chs = v.plan.chapters;
    const n = chs.filter((c) => c.status === 'completed').length;
    const pct = Math.round((n / chs.length) * 100);
    const stage = stagesOf(chs);
    return h('section', { class: 'card galaxy-card' },
      h('div', { class: 'galaxy-head' },
        h('div', { class: 'gbadge' + (n === chs.length ? ' earned' : ''), style: `--p:${pct}` }, h('span', {}, n === chs.length ? '🏆' : '🌌')),
        h('div', {},
          h('h3', {}, galaxyOf(v.plan)),
          h('div', { class: 'muted small' }, `${v.plan.title} · 행성 ${n}/${chs.length} 수집`),
          h('span', { class: 'badge', style: n === chs.length ? `background:${COLORS.completed};color:${INK.completed}` : `background:${COLORS.locked};color:${INK.locked}` },
            n === chs.length ? '은하 정복 뱃지 획득' : `은하 뱃지까지 ${chs.length - n}개`)),
        h('button', { onclick: () => showProject(v.id) }, '행성 지도 →')),
      h('div', { class: 'planet-badges' }, chs.map((c) => {
        const ok = c.status === 'completed';
        return h('div', { class: 'pbadge' + (ok ? ' earned' : ''), title: ok ? `${c.title} · 최고 ${Math.round(c.best_ratio * 100)}%` : '아직 정복하지 못한 행성' },
          h('img', { src: planetImage(ok ? c : { ...c, status: 'locked' }, stage[c.id], false), alt: '' }),
          h('b', {}, ok ? planetOf(c) : '???'),
          h('small', {}, ok ? (c.motto || c.title) : c.title));
      })));
  };

  $app.replaceChildren(h('div', { class: 'dash' },
    h('div', { class: 'dash-main' },
      h('h1', { class: 'page-title' }, '🏅 행성 컬렉션'),
      h('p', { class: 'muted page-sub' }, '탐사 내용 검토를 통과해 정복한 행성이 뱃지로 쌓여요. 은하의 모든 행성을 정복하면 은하 뱃지를 받아요.'),
      h('div', { class: 'stats' },
        h('div', { class: 'stat' }, h('div', { class: 'chip', style: 'background:var(--green-tint)' }, '🪐'),
          h('div', {}, h('div', { class: 'num' }, `${got}/${all.length}`), h('b', {}, '수집한 행성'))),
        h('div', { class: 'stat' }, h('div', { class: 'chip', style: 'background:var(--orange-tint)' }, '🏆'),
          h('div', {}, h('div', { class: 'num' }, `${galaxies}/${views.length}`), h('b', {}, '정복한 은하'))),
        h('div', { class: 'stat' }, h('div', { class: 'chip', style: 'background:var(--plum-tint)' }, '✨'),
          h('div', {}, h('div', { class: 'num' }, all.length ? `${Math.round((got / all.length) * 100)}%` : '0%'), h('b', {}, '컬렉션 달성률')))),
      views.length ? views.map(galaxyBadge) : h('p', { class: 'muted' }, '아직 탐사한 은하가 없어요. "새 탐사"에서 출발해 보세요.'))));
}

// ---------------------------------------------------------------- 프로젝트(그래프)
async function showProject(pid, selectId) {
  setNav(null);
  let view;
  try { view = await api('/projects/' + pid); } catch (e) { return fail(e); }
  const plan = view.plan;
  if (!plan.galaxy && !tried.has(pid)) {
    tried.add(pid);
    try {
      await waitJob(() => api(`/projects/${pid}/cosmos`, { method: 'POST' }),
        '행성에 이름을 붙이는 중입니다', '챕터의 목표와 특성에 맞는 은하·행성 이름을 짓고 있어요');
      return showProject(pid, selectId);
    } catch (e) { console.warn(e); }
  }
  const graph = h('div', { id: 'graph' });
  const side = h('div', { class: 'side' });
  const extras = plan.extras || [];
  const all = [...plan.chapters, ...extras];
  const conquered = plan.chapters.every((c) => c.status === 'completed');

  $app.replaceChildren(
    h('div', { class: 'topbar' }, h('button', { onclick: () => showHome().catch(fail) }, '← 관제 센터'),
      h('h1', {}, '🌌 ' + galaxyOf(plan), h('small', { class: 'muted' }, plan.title))),
    h('div', { class: 'legend' }, Object.entries(LABELS).map(([k, v]) =>
      h('span', {}, h('i', { style: `background:${INK[k]}` }), v)),
      h('span', {}, `정복 기준: 탐사 내용 검토 ${Math.round(view.pass_ratio * 100)}%`),
      extras.length > 0 && h('span', {}, h('i', { class: 'dash-line' }), `위성·갈래 ${extras.filter((x) => x.status === 'completed').length}/${extras.length} 정복 (본 항로 진도와 별도)`),
      conquered && h('button', { class: 'primary small-btn', onclick: () => nextGoals(view, side) }, '🌠 다음 목표 추천')),
    h('div', { class: 'proj-view' }, graph, side));

  const byId = Object.fromEntries(all.map((c) => [c.id, c]));
  const stage = stagesOf(all);
  const face = '"Segoe UI", "Malgun Gothic", sans-serif';
  const nodes = new vis.DataSet(plan.chapters.map((c, i) => ({
    id: c.id, shape: 'image', image: planetImage(c, stage[c.id], false),
    size: 34 + c.difficulty * 10, // 난이도가 높을수록 큰 행성
    label: `<b>${c.status === 'completed' ? '🚩 ' : ''}${esc(planetOf(c))}</b>\n${i + 1}. ${esc(c.title)}`
      + (c.status === 'completed' ? ' · 정복 완료' : c.attempts ? ` · 최고 ${Math.round(c.best_ratio * 100)}%` : ''),
    widthConstraint: { maximum: 210 },
    font: { multi: 'html', face, size: 12, color: c.status === 'locked' ? '#77759a' : '#b9b6dc', strokeWidth: 0, background: 'rgba(12,13,38,.85)',
      bold: { face, size: 16, color: c.status === 'locked' ? '#8f8db5' : c.status === 'completed' ? INK.completed : '#ffffff' } },
  })).concat(extras.map((c) => ({ // 위성은 작게, 갈래는 중간 크기. 번호 없이 표시
    id: c.id, shape: 'image', image: planetImage(c, stage[c.id], false), size: c.kind === 'satellite' ? 20 : 28,
    label: `<b>${c.kind === 'satellite' ? '🛰 ' : '↳ '}${esc(planetOf(c))}</b>${c.status === 'completed' ? ' · 정복' : ''}`,
    widthConstraint: { maximum: 170 },
    font: { multi: 'html', face, size: 11, color: '#9fe6ff', strokeWidth: 0, background: 'rgba(12,13,38,.85)',
      bold: { face, size: 13, color: c.status === 'completed' ? INK.completed : '#bfefff' } },
  }))));
  const extraEdge = { dashes: [3, 6], color: { color: 'rgba(90,216,255,.55)', hover: '#5ad8ff', highlight: '#ffffff' } };
  const edges = new vis.DataSet([
    ...plan.chapters.flatMap((c) => c.prerequisites.map((p) => ({ from: p, to: c.id, arrows: 'to' }))),
    ...extras.flatMap((c) => [...(c.parent ? [c.parent] : []), ...c.prerequisites]
      .filter((p) => byId[p]).map((p) => ({ from: p, to: c.id, arrows: 'to', ...extraEdge }))),
  ]);
  network = new vis.Network(graph, { nodes, edges }, {
    layout: { hierarchical: { direction: 'UD', sortMethod: 'directed', levelSeparation: 220, nodeSpacing: 260 } },
    physics: false, interaction: { hover: true },
    edges: { color: { color: 'rgba(169,159,255,.4)', hover: '#a99fff', highlight: '#ffffff' }, width: 1.6, dashes: false, smooth: { type: 'cubicBezier' } },
  });

  let current = null;
  const select = (id) => {
    const c = byId[id];
    if (current) nodes.update({ id: current, image: planetImage(byId[current], stage[current], false) });
    nodes.update({ id, image: planetImage(c, stage[id], true) });
    current = id;
    const topic = h('input', { type: 'text', placeholder: '예) pivot_table은 groupby와 뭐가 다르지?' });
    const more = (kind) => (topic.value.trim() ? exploreMore(pid, c.id, topic.value, kind, view) : topic.focus());
    fill(side,
      c.kind && h('span', { class: 'badge extra-badge' }, c.kind === 'satellite' ? '🛰 위성 행성 · 자유 탐사' : '↳ 갈래 항로 · 자유 탐사'),
      h('span', { class: 'badge', style: `background:${COLORS[c.status]};color:${INK[c.status]}` }, '● ' + LABELS[c.status]),
      h('h2', {}, '🪐 ' + planetOf(c)), c.motto && h('p', { class: 'motto' }, c.motto),
      h('p', { class: 'chapter-name' }, `📘 ${c.title}`), h('p', {}, c.description),
      h('p', { class: 'muted' }, `난이도 ${c.difficulty}/5 · 약 ${c.estimated_hours}시간` +
        (c.attempts ? ` · 시도 ${c.attempts}회 · 최고 ${Math.round(c.best_ratio * 100)}%` : '')),
      c.kind ? h('p', { class: 'muted' }, `🪐 ${c.parent && byId[c.parent] ? `${planetOf(byId[c.parent])}에서 갈라짐` : '앞 행성에서 이어짐'} · 관심사: ${c.topic}`)
        : c.prerequisites.length ? h('p', {}, '🛸 경유 행성: ', c.prerequisites.map((p) => byId[p] && planetOf(byId[p])).join(', ')) : h('p', { class: 'muted' }, '🛸 첫 번째 착륙지'),
      h('h4', {}, '세부 목차'), h('ul', {}, c.sections.map((s) => h('li', {}, s.title))),
      h('h4', {}, '완료 기준'), h('ul', {}, c.completion_criteria.map((s) => h('li', {}, s))),
      h('button', { class: 'primary', disabled: c.status === 'locked',
        onclick: async () => { await playLanding({ color: TONES[c.status][1] }); showLearn(pid, c.id); } },
        c.status === 'locked' ? '경유 행성을 먼저 정복하세요' : c.attempts ? '🛬 다시 착륙하기' : '🛬 착륙하기'),
      h('div', { class: 'explore-box' },
        h('h4', {}, '🔭 이 행성에서 더 탐사하기'),
        h('p', { class: 'muted small' }, `궁금해진 개념·더 깊이 볼 주제·다음 목표를 적어 주세요. 위성·갈래는 이 은하에 ${extras.length}/${view.max_extras}개 붙었어요.`),
        topic,
        h('div', { class: 'explore-btns' },
          h('button', { title: '개념 하나를 다루는 짧은 챕터', onclick: () => more('satellite') }, '🛰 위성 행성'),
          h('button', { title: '이 은하에서 갈라지는 몇 개의 챕터', onclick: () => more('branch') }, '↳ 갈래 항로'),
          h('button', { title: '배운 내용을 선수 지식으로 넘겨 새 목표로', onclick: () => more('galaxy') }, '🌌 새 은하'))));
  };
  network.on('click', (p) => { if (p.nodes[0]) select(p.nodes[0]); });
  network.once('afterDrawing', () => network?.fit()); // 라벨까지 다 들어오게 첫 화면을 맞춘다
  const first = (selectId && byId[selectId] ? selectId : null) || plan.chapters.find((c) => c.status !== 'completed' && c.status !== 'locked')?.id || plan.chapters[0].id;
  select(first);
}

// ---------------------------------------------------------------- 새 관심사 이어 가기
// kind: satellite(개념 하나, 짧은 챕터) | branch(갈래 항로, 몇 개 챕터) | galaxy(새 은하)
async function exploreMore(pid, parent, topic, kind, view) {
  topic = topic.trim();
  if (kind === 'galaxy') {
    try { view = view || await api('/projects/' + pid); } catch (e) { return fail(e); }
    return newGalaxyFrom(view.plan, topic);
  }
  try {
    const r = await waitJob(() => api(`/projects/${pid}/extras`, { method: 'POST', body: { parent, topic, kind } }),
      kind === 'satellite' ? '위성 행성을 띄우는 중입니다' : '갈래 항로를 그리는 중입니다',
      `"${topic}" · 기존 행성과 목차가 겹치지 않게, 모자란 선행 지식은 위성으로 먼저 넣어요`);
    if (r.cancelled) return;
    toast(`🛰 새 행성 ${r.added}개가 지도에 붙었어요. 본 항로 진도와는 따로 셉니다.`, 'info');
    showProject(pid, r.first);
  } catch (e) { fail(e); }
}

// 은하에서 배운 내용을 선수 지식으로 넘겨 새 탐사 화면을 연다
function newGalaxyFrom(plan, goal) {
  const done = [...plan.chapters, ...(plan.extras || [])].filter((c) => c.status === 'completed');
  const learned = done.map((c) => `- ${c.title}: ${c.sections.map((s) => s.title).join(', ')}`).join('\n');
  showNew({ goal, background: `${plan.background}\n\n[먼저 탐사한 "${galaxyOf(plan)}"에서 이미 배운 것 — 다시 가르치지 않아도 됨]\n${learned || '- (아직 정복한 행성 없음)'}` });
}

// 은하를 완주하면 이어 갈 만한 다음 목표 2~3개를 추천한다
async function nextGoals(view, side) {
  try {
    const r = await waitJob(() => api(`/projects/${view.id}/next-goals`, { method: 'POST' }),
      '다음 목적지를 찾는 중입니다', '배운 내용을 바탕으로 이어 갈 목표를 고르고 있어요');
    side.replaceChildren(h('h2', {}, '🌠 다음 목표 추천'),
      h('p', { class: 'muted' }, '고르면 이 은하에서 배운 내용을 선수 지식으로 넘겨 새 탐사를 준비해요.'),
      r.goals.map((g) => h('div', { class: 'card goal-card' }, h('b', {}, g.goal), h('p', { class: 'muted small' }, g.why),
        h('button', { class: 'primary', onclick: () => newGalaxyFrom(view.plan, g.goal) }, '🌌 이 목표로 새 은하'))));
  } catch (e) { fail(e); }
}

// ---------------------------------------------------------------- 학습 화면
async function showLearn(pid, cid, tab = 'lecture') {
  setNav(null);
  if (network) { network.destroy(); network = null; }
  let view;
  try { view = await api('/projects/' + pid); } catch (e) { return fail(e); }
  const c = [...view.plan.chapters, ...(view.plan.extras || [])].find((x) => x.id === cid);
  if (!c) return showProject(pid);

  if (!c.has_lecture) {
    try {
      await waitScene('surveyScene', { color: TONES[c.status][1], stages: LECTURE_STAGES },
        () => api(`/projects/${pid}/chapters/${cid}/lecture`, { method: 'POST' }),
        '탐사 기록을 작성하는 중입니다', '1~2분 걸려요 · 돌아가도 작성은 계속되고, 다시 착륙하면 이어서 기다려요',
        { kind: 'lecture', pid, cid });
    } catch (e) { fail(e); return showProject(pid, cid); }
  }

  const body = h('div', { class: 'learn' });
  const tabs = h('div', { class: 'tabs' },
    h('button', { class: tab === 'lecture' ? 'on' : '', onclick: () => showLearn(pid, cid, 'lecture') }, '📜 탐사 기록'),
    h('button', { class: tab === 'quiz' ? 'on' : '', onclick: () => showLearn(pid, cid, 'quiz') }, '🔭 탐사 내용 검토'));
  $app.replaceChildren(
    h('div', { class: 'topbar' },
      h('button', { onclick: () => showProject(pid, cid) }, '← 행성 지도'),
      h('h1', {}, `🪐 ${planetOf(c)}`, h('small', { class: 'muted' }, c.title)), tabs,
      h('button', { title: '탐사 기록 다시 작성', onclick: async () => {
        if (!confirm('탐사 기록을 새로 작성할까요?')) return;
        try {
          await waitScene('surveyScene', { color: TONES[c.status][1], stages: LECTURE_STAGES },
            () => api(`/projects/${pid}/chapters/${cid}/lecture?force=true`, { method: 'POST' }),
            '탐사 기록을 다시 작성하는 중입니다', '1~2분 걸려요', { kind: 'lecture', pid, cid });
          showLearn(pid, cid, tab);
        } catch (e) { fail(e); }
      } }, '↻')),
    body);
  if (tab === 'lecture') lectureTab(body, pid, c); else quizTab(body, pid, c, view);
}

function lectureTab(body, pid, c) {
  // allow-same-origin: 고른 글자를 읽어 "이 개념 더 탐사하기"를 띄우려고. 스크립트는 여전히 막는다.
  const frame = h('iframe', { src: `/api/projects/${pid}/chapters/${c.id}/lecture.html`,
    sandbox: 'allow-same-origin allow-popups allow-popups-to-escape-sandbox' });
  const pop = h('div', { class: 'explore-pop', hidden: true });
  frame.addEventListener('load', () => {
    const doc = frame.contentDocument;
    if (!doc) return;
    doc.addEventListener('mousedown', () => { pop.hidden = true; });
    doc.addEventListener('mouseup', () => setTimeout(() => {
      const sel = doc.getSelection();
      const text = sel.toString().replace(/\s+/g, ' ').trim();
      if (text.length < 2 || text.length > 80 || !sel.rangeCount) return;
      const r = sel.getRangeAt(0).getBoundingClientRect();
      const f = frame.getBoundingClientRect(), b = body.getBoundingClientRect();
      fill(pop, h('b', {}, `🔭 "${text}" 더 탐사하기`),
        h('button', { onclick: () => { pop.hidden = true; exploreMore(pid, c.id, text, 'satellite'); } }, '🛰 위성 행성'),
        h('button', { onclick: () => { pop.hidden = true; exploreMore(pid, c.id, text, 'branch'); } }, '↳ 갈래 항로'));
      pop.style.left = `${Math.max(8, f.left - b.left + r.left)}px`;
      pop.style.top = `${f.top - b.top + r.bottom + 8}px`;
      pop.hidden = false;
    }));
  });
  body.append(frame, pop);
  const tutor = tutorPanel(body, pid, c, true);
  if (tutor.hasHistory) tutor.open(); // 이어서 교신하던 대화면 열어 둔다
}

// 관제 AI 대화창. 탐사 기록·검토 화면이 같이 쓴다. fab이면 오른쪽 아래 호출 버튼을 둔다.
function tutorPanel(body, pid, c, fab) {
  // 탭을 옮기거나 새로고침해도 대화가 남게 챕터별로 저장한다
  const chatKey = `chat:${pid}:${c.id}`;
  const history = saved(chatKey, []);
  // 답 아래에 "이 주제로 위성 행성 만들기". 주제는 그 답을 부른 질문
  const botMsg = (m, question) => {
    const d = h('div', { class: 'msg bot' }); d.innerHTML = md(m.view || m.content);
    if (question) d.append(h('button', { class: 'msg-act', onclick: () => exploreMore(pid, c.id, question, 'satellite') }, '🛰 이 주제로 위성 행성 만들기'));
    return d;
  };
  const log = h('div', { class: 'log' }, h('div', { class: 'msg bot' }, '관제 센터입니다. 막히는 부분을 교신해 주세요.'),
    history.map((m, i) => (m.role === 'user' ? h('div', { class: 'msg user' }, m.content) : botMsg(m, history[i - 1]?.content))));
  const input = h('input', { type: 'text', placeholder: '관제 AI에게 보낼 교신' });
  const send = h('button', { class: 'primary', type: 'submit' }, '송신');
  const panel = h('div', { class: 'chat', hidden: true },
    h('div', { class: 'topbar' }, h('h1', {}, '📡 관제 AI'),
      h('button', { onclick: () => toggle(false) }, '✕')),
    log,
    h('form', { onsubmit: async (ev) => {
      ev.preventDefault();
      const text = input.value.trim(); if (!text) return;
      input.value = ''; send.disabled = true;
      log.append(h('div', { class: 'msg user' }, text));
      const wait = h('div', { class: 'msg bot muted' }, '교신 수신 중…'); log.append(wait);
      log.scrollTop = log.scrollHeight;
      try {
        const r = await waitJob(() => api(`/projects/${pid}/chapters/${c.id}/chat`,
          { method: 'POST', body: { message: text, history: history.map(({ role, content }) => ({ role, content })) } }));
        const m = { role: 'assistant', content: r.reply, view: r.view };
        history.push({ role: 'user', content: text }, m);
        save(chatKey, history);
        const d = botMsg(m, text); wait.replaceWith(d);
        log.scrollTop = d.offsetTop - 12; // 답의 첫머리가 보이게
      } catch (e) { wait.className = 'msg bot err'; wait.textContent = '오류: ' + e.message; }
      send.disabled = false; input.focus();
    } }, input, send));
  const btn = fab && h('button', { class: 'primary fab', onclick: () => toggle(true) }, '📡 관제 AI 호출');
  function toggle(open) { panel.hidden = !open; if (btn) btn.hidden = open; if (open) { input.focus(); log.scrollTop = log.scrollHeight; } }
  body.append(...[panel, btn].filter(Boolean));
  return { open: () => toggle(true), hasHistory: history.length > 0 };
}

// ---------------------------------------------------------------- 탐사 내용 검토(퀴즈)
async function quizTab(body, pid, c, view) {
  const pane = h('div', { class: 'pane' });
  body.append(pane);
  const tutor = tutorPanel(body, pid, c, false);
  const base = `/projects/${pid}/chapters/${c.id}`;

  const generate = async () => {
    try {
      const q = await waitScene('surveyScene', { color: TONES[c.status][1], stages: QUIZ_STAGES },
        () => api(base + '/quiz', { method: 'POST' }),
        '검토 문항을 준비하는 중입니다', `1분쯤 걸려요 · 객관식 10 + 주관식 3 · 쉬운 문제부터 점점 어렵게${c.attempts ? ' · 지난 이탈 지점 반영' : ''}`,
        { kind: 'quiz', pid, cid: c.id });
      renderQuiz(q);
    } catch (e) { fail(e); }
  };

  function renderQuiz(q) {
    const nM = q.multiple_choice.length;
    const items = [...q.multiple_choice.map((m) => ({ kind: 'mcq', ...m })),
      ...q.short_answer.map((s) => ({ kind: 'short', ...s }))];
    // 작성 중인 답·다시 볼 표시는 퀴즈별로 저장해 페이지·탭을 옮겨도 남게 한다(채점하면 지움)
    const ansKey = 'quizAns:' + q.id;
    const st = saved(ansKey, {});
    const mcqAns = st.mcq || new Array(nM).fill(null);
    const shortAns = st.short || q.short_answer.map(() => '');
    const flags = st.flag || [];
    let idx = st.idx || 0; // 지금 페이지에 있는 문항 하나
    const keep = () => save(ansKey, { mcq: mcqAns, short: shortAns, flag: flags, idx });

    const submit = async () => {
      const blank = mcqAns.filter((a) => a == null).length + shortAns.filter((a) => !a.trim()).length;
      if (blank && !confirm(`답하지 않은 문항이 ${blank}개 있습니다. 관제 센터로 전송할까요?`)) return;
      try {
        const r = await waitJob(() => api(base + '/grade', { method: 'POST',
          body: { quiz_id: q.id, mcq: mcqAns, short: shortAns } }), '관제 센터가 검토 결과를 분석하는 중입니다');
        localStorage.removeItem(ansKey);
        renderResult(r);
        if (r.supplement_job) watchSupplement(r.supplement_job);
      } catch (e) { fail(e); }
    };

    const answered = (i) => (i < nM ? mcqAns[i] != null : shortAns[i - nM].trim() !== '');
    const side = h('aside', { class: 'quiz-side' });
    pane.classList.add('wide');

    // 오른쪽 패널: 문항 번호(푼·안 푼·다시 볼), 섹션별 진행률, 보기 전환, 관제 AI, 전송
    function drawSide(page) {
      const secs = [];
      items.forEach((it, i) => {
        const name = it.section || '전체';
        let g = secs.find((x) => x.name === name);
        if (!g) secs.push(g = { name, items: [] });
        g.items.push(i);
      });
      const multi = saved('quizView', 'multi') === 'multi';
      fill(side,
        h('div', { class: 'qgrid' }, items.map((_, i) => h('button', {
          class: 'qn' + (answered(i) ? ' done' : '') + (flags[i] ? ' flag' : '') + (page.includes(i) ? ' on' : ''),
          title: `${i + 1}번 · ${answered(i) ? '답함' : '안 답함'}${flags[i] ? ' · 다시 볼 문항' : ''}`,
          onclick: () => { idx = i; keep(); show(i); } }, String(i + 1)))),
        h('div', { class: 'qlegend muted small' }, h('span', { class: 'qn done' }, ''), '답함 ', h('span', { class: 'qn' }, ''), '안 답함 ',
          h('span', { class: 'qn flag' }, ''), '다시 볼'),
        h('div', { class: 'sec-prog' }, h('h4', {}, '섹션별 진행률'), secs.map((g) => {
          const n = g.items.filter(answered).length;
          return h('div', { class: 'sp' }, h('div', { class: 'small' }, h('span', {}, g.name), h('b', {}, ` ${n}/${g.items.length}`)),
            h('div', { class: 'bar' }, h('i', { style: `width:${(n / g.items.length) * 100}%` })));
        })),
        h('div', { class: 'view-toggle' },
          h('button', { class: multi ? 'on' : '', onclick: () => { save('quizView', 'multi'); show(); } }, '여러 문항'),
          h('button', { class: multi ? '' : 'on', onclick: () => { save('quizView', 'single'); show(); } }, '한 문항씩')),
        h('div', { class: 'font-size' }, h('span', { class: 'muted small' }, '글자 크기'),
          h('button', { title: '작게', onclick: () => { setQfs(-1); drawSide(page); } }, '가-'),
          h('b', { class: 'small' }, `${saved('qfs', 16)}px`),
          h('button', { title: '크게', onclick: () => { setQfs(1); drawSide(page); } }, '가+')),
        h('button', { onclick: () => tutor.open() }, '📡 관제 AI 호출'),
        h('button', { class: 'primary', onclick: submit }, '📡 관제 센터로 전송'));
    }

    function qBox(i, page) {
      const it = items[i];
      let input;
      if (it.kind === 'mcq') {
        input = it.choices.map((ch, j) => h('label', { class: 'choice' },
          h('input', { type: 'radio', name: 'm' + i, checked: mcqAns[i] === j,
            // 선택된 보기를 다시 누르면 선택을 푼다(click 때 mcqAns는 아직 이전 값)
            onclick: (e) => { if (mcqAns[i] === j) { e.target.checked = false; mcqAns[i] = null; } else mcqAns[i] = j;
              idx = i; keep(); drawSide(page); } }), ' ', inline(ch)));
      } else {
        input = h('textarea', { oninput: (e) => { shortAns[i - nM] = e.target.value; idx = i; keep(); drawSide(page); } });
        input.value = shortAns[i - nM];
      }
      const flag = h('button', { class: 'flag-btn' + (flags[i] ? ' on' : ''), onclick: () => {
        flags[i] = !flags[i]; keep(); flag.className = 'flag-btn' + (flags[i] ? ' on' : '');
        flag.textContent = flags[i] ? '🚩 다시 볼 문항' : '🏳 다시 볼 문항 표시'; drawSide(page);
      } }, flags[i] ? '🚩 다시 볼 문항' : '🏳 다시 볼 문항 표시');
      return h('div', { class: 'q card', id: 'q' + i },
        h('div', { class: 'qhead muted' }, `${i + 1} / ${items.length} · ${it.kind === 'mcq' ? '객관식' : '주관식'}${it.difficulty ? ` · 난이도 ${it.difficulty}/10` : ''}`, flag),
        h('h4', {}, `${i + 1}. `, qtext(it.question)),
        input);
    }

    // focus: 번호를 눌러 온 문항(그 문항으로 스크롤)
    function show(focus) {
      if (!pane.isConnected) return;
      const pages = quizPages(items, !NARROW.matches && saved('quizView', 'multi') === 'multi');
      const pi = Math.max(0, pages.findIndex((p) => p.includes(idx)));
      const page = pages[pi];
      const go = (k) => { idx = pages[k][0]; keep(); show(); };
      const sec = items[page[0]].section;
      fill(pane, h('div', { class: 'quiz-layout' },
        h('div', { class: 'quiz-main' },
          h('h2', {}, `🔭 ${planetOf(c)} 탐사 내용 검토`),
          h('p', { class: 'muted' }, `객관식 ${nM}문항(각 1점) + 주관식 ${q.short_answer.length}문항(각 2점) · 통과 ${Math.round(view.pass_ratio * 100)}%`),
          sec && h('div', { class: 'sec-label' }, `📘 ${sec}`),
          page.map((i) => qBox(i, page)),
          h('div', { class: 'qnav' },
            h('button', { disabled: pi === 0, onclick: () => go(pi - 1) }, '← 이전'),
            h('span', { class: 'muted small' }, `${pi + 1} / ${pages.length} 페이지`),
            pi === pages.length - 1 ? h('button', { class: 'primary', onclick: submit }, '📡 관제 센터로 전송')
              : h('button', { class: 'primary', onclick: () => go(pi + 1) }, '다음 →'))),
        side));
      drawSide(page);
      if (focus != null) document.getElementById('q' + focus)?.scrollIntoView({ block: 'nearest' });
      else pane.scrollTop = 0;
      const ta = pane.querySelector('textarea'); if (ta && page.length === 1) ta.focus();
    }
    NARROW.onchange = () => show(); // 창 너비가 980px를 넘나들면 배치를 바꾼다
    show();
  }

  function renderResult(r, fromHistory = false) {
    const pct = Math.round(r.ratio * 100);
    const fb = r.feedback;
    const next = view.plan.chapters.filter((x) => x.prerequisites.includes(c.id));
    pane.classList.remove('wide');
    fill(pane, 
      fromHistory && h('div', { style: 'display:flex;gap:10px;align-items:center;margin-bottom:12px' },
        h('button', { onclick: renderHistory }, '← 검토 일지'),
        h('span', { class: 'muted' }, fmtTime(r.time))),
      h('div', { class: 'card' },
        h('div', { class: 'score', style: `color:${r.passed ? 'var(--ok)' : 'var(--bad)'}` }, `${r.score} / ${r.max_score} (${pct}%)`),
        h('b', {}, r.passed ? '🚩 행성 정복! 이 행성의 탐사를 마쳤습니다.' : `아직 정복 기준(${Math.round(view.pass_ratio * 100)}%)에 못 미쳤어요.`),
        h('p', {}, inline(fb.summary))),
      fb.weaknesses.length ? h('div', {},
        h('h3', {}, '🔎 항로 이탈 지점 (보완할 개념)'),
        fb.weaknesses.map((w) => h('div', { class: 'weak' },
          h('b', {}, inline(w.concept)), h('div', { class: 'muted' }, inline(w.evidence)),
          h('div', {}, '👉 ', inline(w.study_suggestion))))) : null,
      fb.next_steps.length ? h('div', {}, h('h3', {}, '🧭 다음 항로'), h('ul', {}, fb.next_steps.map((s) => h('li', {}, inline(s))))) : null,
      h('div', { style: 'display:flex;gap:10px;margin:16px 0;flex-wrap:wrap' },
        h('button', { onclick: () => showLearn(pid, c.id, 'lecture') }, '📜 탐사 기록 다시 보기'),
        h('button', { onclick: renderHistory }, '🗂 검토 일지'),
        h('button', { class: r.passed ? '' : 'primary', onclick: generate },
          fb.weaknesses.length ? '🔁 이탈 지점 재검토' : '🔁 새 검토 받기'),
        r.passed && !fromHistory && h('button', { class: 'primary', onclick: () => showProject(pid, next[0]?.id || c.id) },
          next.length ? '🚀 다음 행성으로 →' : '🗺 행성 지도로')),
      h('h3', {}, '문항별 검토 결과'),
      r.mcq.map((m) => h('div', { class: 'q' },
        h('h4', {}, `${m.index + 1}. ${m.correct ? '✅' : '❌'} `, qtext(m.question)),
        m.choices.map((ch, j) => h('div', { class: 'choice ' + (j === m.answer_index ? 'right' : j === m.chosen ? 'wrong' : '') }, inline(ch))),
        h('div', { class: 'muted' }, '해설: ', inline(m.explanation)))),
      r.short.map((s) => h('div', { class: 'q' },
        h('h4', {}, `${r.mcq.length + s.index + 1}. (${s.score}/2점) `, qtext(s.question)),
        h('div', {}, h('b', {}, '내 답: '), s.student_answer || '(빈 답)'),
        h('div', {}, h('b', {}, '모범 답안: '), inline(s.model_answer)),
        h('div', { class: 'muted' }, inline(s.comment)))));
    pane.scrollTop = 0;
  }

  // 불합격이면 서버가 보충 강의를 뒤에서 쓴다. 시작과 끝을 알려 준다.
  async function watchSupplement(job) {
    toast('🔁 이탈 지점을 바탕으로 보충 탐사 기록을 쓰고 있어요. 끝나면 알려 드릴게요.', 'info');
    try {
      const r = await waitJob(async () => ({ job }));
      if (r.added) toast(`📜 보충 탐사 기록 ${r.added}개가 탐사 기록 맨 위에 추가됐어요.`, 'info');
    } catch (e) { fail(e); }
  }

  const fmtTime = (t) => new Date(t * 1000).toLocaleString('ko-KR',
    { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });

  async function renderHistory() {
    let list = [];
    try { list = await api(base + '/results'); } catch (e) { return fail(e); }
    pane.classList.remove('wide');
    fill(pane,
      h('h2', {}, `🗂 ${planetOf(c)} 검토 일지`),
      h('div', { style: 'display:flex;gap:10px;margin-bottom:16px' },
        h('button', { onclick: () => showLearn(pid, c.id, 'quiz') }, '← 탐사 내용 검토'),
        h('button', { class: 'primary', onclick: generate }, '🔁 새 검토 받기')),
      list.length ? list.map((r, i) => {
        const wrong = r.mcq.filter((m) => !m.correct).length
          + r.short.filter((s) => s.score < 2).length;
        return h('div', { class: 'q', style: 'cursor:pointer', onclick: () => renderResult(r, true) },
          h('h4', {}, `${list.length - i}차 검토 · ${r.passed ? '🚩 정복' : '❌ 미정복'} · ${r.score} / ${r.max_score} (${Math.round(r.ratio * 100)}%)`),
          h('div', { class: 'muted' }, `${fmtTime(r.time)} · 틀리거나 감점된 문항 ${wrong}개`
            + (r.feedback.weaknesses.length ? ' · 이탈 지점: ' + r.feedback.weaknesses.map((w) => w.concept).join(', ') : '')));
      }) : h('p', { class: 'muted' }, '아직 검토 일지가 없습니다. 탐사 내용 검토를 마치면 여기에 남습니다.'));
    pane.scrollTop = 0;
  }

  // 진행 중인 퀴즈가 있으면 이어서, 없으면 시작 화면
  let existing = null;
  try { existing = await api(base + '/quiz'); } catch (_) {}
  fill(pane, 
    h('h2', {}, `🔭 ${planetOf(c)} 탐사 내용 검토`),
    h('p', {}, '탐사 기록을 충분히 읽었다면 검토를 시작하세요. 쉬운 문제부터 점점 어려워지며, 틀린 문항으로 항로 이탈 지점을 찾아 드립니다.'),
    h('div', { style: 'display:flex;gap:10px' },
      h('button', { class: 'primary', onclick: generate }, c.attempts ? '🔁 이탈 지점 재검토' : '🔭 검토 시작'),
      existing && h('button', { onclick: () => renderQuiz(existing) }, '⏯ 진행 중인 검토 이어 하기'),
      h('button', { onclick: renderHistory }, '🗂 검토 일지')));
}

// 새로고침 전에 기다리던 생성 작업이 있으면 이어서 기다린 뒤 그 화면으로 간다.
async function boot() {
  const p = saved('pendingJob', null);
  if (p) {
    try {
      const r = await waitScene(p.sceneName, p.opts, async () => ({ job: p.job }), p.msg, '새로고침 전에 시작한 작업을 이어서 기다려요', p);
      if (p.kind === 'plan') return r.id ? showProject(r.id) : showHome();
      return showLearn(p.pid, p.cid, p.kind === 'quiz' ? 'quiz' : 'lecture');
    } catch (e) { localStorage.removeItem('pendingJob'); fail(e); }
  }
  await showHome();
  if (!saved('guideSeen', false)) showGuide();
}
boot().catch(fail);
