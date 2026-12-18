const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const { spawn } = require('child_process');
const net = require('net');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

// 두 번째 실행은 기존 창을 앞으로: 백엔드 둘이 같은 data 폴더에 동시에 쓰지 않게
const primary = app.requestSingleInstanceLock();
if (!primary) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
const TOKEN = crypto.randomBytes(24).toString('hex'); // 실행마다 새로: 다른 프로그램이 로컬 API를 못 부르게

const ROOT = path.join(__dirname, '..');
let py = null;
let win = null;
let spawnErr = null;

// 고정 포트를 먼저 쓴다: localStorage(이어 풀기·채팅 기록·설정)는 origin(포트)마다 따로라 포트가 바뀌면 사라진다
function freePort(want = 48765) {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', (e) => (want ? freePort(0).then(resolve, reject) : reject(e)));
    s.listen(want, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

async function waitHealthy(port, tries = 120) {
  for (let i = 0; i < tries; i++) {
    if (spawnErr) throw new Error('Python을 실행하지 못했습니다: ' + spawnErr.message);
    if (py && py.exitCode !== null) throw new Error('Python 백엔드가 종료되었습니다.');
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (r.ok) return await r.json();
    } catch (_) { /* 아직 기동 중 */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('백엔드 기동 시간 초과');
}

async function start() {
  const port = await freePort();
  // PYTHON 환경변수 > 프로젝트 .venv > 시스템 python3
  const venvPy = path.join(ROOT, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  py = spawn(process.env.PYTHON || (fs.existsSync(venvPy) ? venvPy : 'python3'), ['-m', 'backend.server'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      STUDY_DATA_DIR: path.join(app.getPath('userData'), 'data'),
      PYTHONUNBUFFERED: '1',
      STUDY_TOKEN: TOKEN,
    },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  py.on('error', (e) => { spawnErr = e; });
  const health = await waitHealthy(port);

  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 980, minHeight: 640,
    title: 'AI 학습 플래너',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  const origin = `http://127.0.0.1:${port}`;
  // 이 창이 백엔드로 보내는 모든 요청(fetch·강의 iframe)에 실행별 비밀값을 붙인다
  win.webContents.session.webRequest.onBeforeSendHeaders({ urls: [origin + '/*'] }, (d, cb) =>
    cb({ requestHeaders: { ...d.requestHeaders, 'X-Study-Token': TOKEN } }));
  // 외부 링크는 기본 브라우저로 연다.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(origin)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); }
  });
  await win.loadURL(origin + (health.keys ? '' : '/?nokeys=1'));
}

// 기본 메뉴(File·Edit·View)를 한국어로. 최소화·닫기는 창 오른쪽 위 버튼과 겹쳐 '창' 메뉴는 뺀다. 기능은 Electron 기본 역할(role)을 그대로 쓴다.
function koreanMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: '파일', submenu: [{ role: 'quit', label: '끝내기' }] },
    { label: '편집', submenu: [
      { role: 'undo', label: '실행 취소' }, { role: 'redo', label: '다시 실행' }, { type: 'separator' },
      { role: 'cut', label: '잘라내기' }, { role: 'copy', label: '복사' }, { role: 'paste', label: '붙여넣기' },
      { role: 'selectAll', label: '모두 선택' }] },
    { label: '보기', submenu: [
      { role: 'reload', label: '새로 고침' }, { role: 'toggleDevTools', label: '개발자 도구' }, { type: 'separator' },
      { role: 'resetZoom', label: '원래 크기' }, { role: 'zoomIn', label: '확대' }, { role: 'zoomOut', label: '축소' },
      { type: 'separator' }, { role: 'togglefullscreen', label: '전체 화면' }] },
  ]));
}

if (primary) app.whenReady().then(() => koreanMenu()).then(() => start().catch((err) => {
  dialog.showErrorBox('시작 실패', String(err.message || err));
  app.quit();
}));

function killPy() { if (py && py.exitCode === null) py.kill(); }
app.on('before-quit', killPy);
app.on('window-all-closed', () => { killPy(); app.quit(); });
