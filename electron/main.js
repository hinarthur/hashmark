const { app, BrowserWindow, ipcMain, dialog, Menu, shell, screen } = require('electron');
const path = require('path');
const fs = require('fs');

let win;
let forceClose = false;

// Restore the last window position/size (and monitor) if it still lies on a connected display.
function savedBounds() {
  const b = readSettings().windowBounds;
  if (!b || ![b.x, b.y, b.width, b.height].every(Number.isFinite)) return null;
  const visible = screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return b.x < a.x + a.width - 50 && b.x + b.width > a.x + 50 && b.y >= a.y - 10 && b.y < a.y + a.height - 50;
  });
  return visible ? b : null;
}
function saveBounds() {
  if (!win || win.isDestroyed() || win.isMinimized()) return;
  const s = readSettings();
  s.windowBounds = win.getNormalBounds();
  s.windowMaximized = win.isMaximized();
  try { fs.mkdirSync(path.dirname(settingsFile()), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(s)); } catch {}
}

function createWindow() {
  const sb = savedBounds();
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 700, minHeight: 450,
    ...(sb || {}),
    title: 'Hashmark',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  if (sb && readSettings().windowMaximized) win.maximize();
  win.on('close', (e) => {
    saveBounds();
    if (forceClose) return;
    e.preventDefault();
    win.webContents.send('app:request-close');
  });
}

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const readSettings = () => { try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { return {}; } };
ipcMain.on('settings:get', (e) => { e.returnValue = readSettings(); });
ipcMain.on('settings:set', (e, k, v) => {
  const s = readSettings(); s[k] = v;
  try { fs.mkdirSync(path.dirname(settingsFile()), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(s)); } catch {}
  e.returnValue = true;
});

const MD_EXT = /\.(md|markdown|mdown|txt)$/i;

ipcMain.handle('dialog:openFiles', async () => {
  const r = await dialog.showOpenDialog(win, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Markdown', extensions: ['md', 'markdown', 'txt'] }, { name: 'All', extensions: ['*'] }],
  });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('dialog:openFolder', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('dialog:saveAs', async (_e, defaultPath) => {
  const r = await dialog.showSaveDialog(win, { defaultPath, filters: [{ name: 'Markdown', extensions: ['md'] }] });
  return r.canceled ? null : r.filePath;
});
ipcMain.handle('fs:readDir', async (_e, dir) => {
  const items = await fs.promises.readdir(dir, { withFileTypes: true });
  return items
    .filter((d) => !d.name.startsWith('.') && d.name !== 'node_modules' && (d.isDirectory() || MD_EXT.test(d.name)))
    .map((d) => ({ name: d.name, path: path.join(dir, d.name), isDir: d.isDirectory() }))
    .sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1));
});
ipcMain.handle('fs:create', async (_e, dir, name, isDir) => {
  name = String(name || '').trim();
  if (!name || /[\\/:*?"<>|]/.test(name) || name === '.' || name === '..') throw new Error('invalid name');
  if (!isDir && !/\.[^.]+$/.test(name)) name += '.md';
  const p = path.join(dir, name);
  if (fs.existsSync(p)) throw new Error('exists');
  if (isDir) await fs.promises.mkdir(p); else await fs.promises.writeFile(p, '', 'utf8');
  return p;
});
ipcMain.handle('fs:rename', async (_e, oldPath, name) => {
  name = String(name || '').trim();
  if (!name || /[\\/:*?"<>|]/.test(name) || name === '.' || name === '..') throw new Error('invalid name');
  const st = await fs.promises.stat(oldPath);
  if (!st.isDirectory() && !/\.[^.]+$/.test(name)) name += '.md';
  const p = path.join(path.dirname(oldPath), name);
  const caseOnly = p.toLowerCase() === oldPath.toLowerCase();
  if (!caseOnly && fs.existsSync(p)) throw new Error('exists');
  await fs.promises.rename(oldPath, p);
  return p;
});
ipcMain.handle('fs:exists', (_e, p) => fs.existsSync(p));
ipcMain.handle('fs:stat', async (_e, p) => {
  try { const s = await fs.promises.stat(p); return { mtimeMs: s.mtimeMs, size: s.size }; } catch { return null; }
});
ipcMain.handle('fs:readFile',(_e, p) => fs.promises.readFile(p, 'utf8'));
ipcMain.handle('fs:writeFile', async (_e, p, content) => { await fs.promises.writeFile(p, content, 'utf8'); return true; });
// Pasted / dropped images go to an "assets" folder next to the document; returns the relative path.
ipcMain.handle('fs:saveImage', async (_e, docPath, name, data) => {
  const dir = path.join(path.dirname(docPath), 'assets');
  await fs.promises.mkdir(dir, { recursive: true });
  let ext = path.extname(String(name)).toLowerCase();
  if (!/^\.(png|jpe?g|gif|webp|svg|bmp)$/.test(ext)) ext = '.png';
  const stem = path.basename(String(name), path.extname(String(name))).replace(/[\/:*?"<>|\s()\[\]]+/g, '-') || 'image';
  let file = stem + ext;
  for (let n = 1; fs.existsSync(path.join(dir, file)); n++) file = `${stem}-${n}${ext}`;
  await fs.promises.writeFile(path.join(dir, file), Buffer.from(data));
  return 'assets/' + file;
});
ipcMain.handle('app:confirm', async (_e, message, buttons) => {
  const r = await dialog.showMessageBox(win, {
    type: 'question', buttons: buttons || ['Save', "Don't Save", 'Cancel'], defaultId: 0, cancelId: 2, message,
  });
  return r.response; // 0 save, 1 discard, 2 cancel
});
ipcMain.handle('app:about', async (_e, title, detail, ok) => {
  await dialog.showMessageBox(win, { type: 'info', buttons: [ok || 'OK'], title, message: `Hashmark ${app.getVersion()}`, detail });
});
ipcMain.handle('app:quit', () => { forceClose = true; win.close(); });
ipcMain.handle('app:argvFiles', () => process.argv.slice(app.isPackaged ? 1 : 2).filter((a) => MD_EXT.test(a) && fs.existsSync(a)));

/* ---------- update check (GitHub Releases) ---------- */
const REPO = 'hinarthur/hashmark';
const verParts = (v) => String(v).replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
const isNewer = (a, b) => {
  const x = verParts(a), y = verParts(b);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
  return false;
};
async function checkForUpdate() {
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Hashmark-update-check' },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return;
    const rel = await res.json();
    const latest = String(rel.tag_name || '');
    const settings = readSettings();
    if (!latest || !isNewer(latest, app.getVersion()) || settings.skipVersion === latest) return;
    const zh = (settings.lang || 'en') === 'zh';
    const r = await dialog.showMessageBox(win, {
      type: 'info',
      buttons: zh ? ['前往下載', '稍後', '略過此版本'] : ['Download', 'Later', 'Skip this version'],
      defaultId: 0, cancelId: 1,
      message: zh ? `Hashmark 有新版本 ${latest}` : `A new version of Hashmark is available: ${latest}`,
      detail: zh ? `目前版本：${app.getVersion()}` : `Current version: ${app.getVersion()}`,
    });
    if (r.response === 0) shell.openExternal(rel.html_url);
    else if (r.response === 2) { settings.skipVersion = latest; try { fs.writeFileSync(settingsFile(), JSON.stringify(settings)); } catch {} }
  } catch { /* offline or rate-limited: stay silent */ }
}

app.whenReady().then(() => {
  createWindow();
  if (app.isPackaged) setTimeout(checkForUpdate, 4000);
});
app.on('window-all-closed', () => app.quit());
