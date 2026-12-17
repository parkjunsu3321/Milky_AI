const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const { spawn } = require('child_process');
const net = require('net');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
let py = null;
let win = null;

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on('error', reject);
  });
}

async function waitHealthy(port, tries = 120) {
  for (let i = 0; i < tries; i++) {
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
    },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  const health = await waitHealthy(port);

  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 980, minHeight: 640,
    title: 'AI 학습 플래너',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  const origin = `http://127.0.0.1:${port}`;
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

// 기본 메뉴(File·Edit·View·Window)를 한국어로. 기능은 Electron 기본 역할(role)을 그대로 쓴다.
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
    { label: '창', submenu: [{ role: 'minimize', label: '최소화' }, { role: 'close', label: '닫기' }] },
  ]));
}

app.whenReady().then(() => koreanMenu()).then(() => start().catch((err) => {
  dialog.showErrorBox('시작 실패', String(err.message || err));
  app.quit();
}));

function killPy() { if (py && py.exitCode === null) py.kill(); }
app.on('before-quit', killPy);
app.on('window-all-closed', () => { killPy(); app.quit(); });
