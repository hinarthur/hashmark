const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

let win;
let forceClose = false;

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 700, minHeight: 450,
    title: 'Hashmark',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  win.on('close', (e) => {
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
ipcMain.handle('fs:readFile', (_e, p) => fs.promises.readFile(p, 'utf8'));
ipcMain.handle('fs:writeFile', async (_e, p, content) => { await fs.promises.writeFile(p, content, 'utf8'); return true; });
ipcMain.handle('app:confirm', async (_e, message, buttons) => {
  const r = await dialog.showMessageBox(win, {
    type: 'question', buttons: buttons || ['Save', "Don't Save", 'Cancel'], defaultId: 0, cancelId: 2, message,
  });
  return r.response; // 0 save, 1 discard, 2 cancel
});
ipcMain.handle('app:quit', () => { forceClose = true; win.close(); });
ipcMain.handle('app:argvFiles', () => process.argv.slice(app.isPackaged ? 1 : 2).filter((a) => MD_EXT.test(a) && fs.existsSync(a)));

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
