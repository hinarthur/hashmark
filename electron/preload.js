const { contextBridge, ipcRenderer, webUtils, webFrame } = require('electron');
const settings = ipcRenderer.sendSync('settings:get') || {};
contextBridge.exposeInMainWorld('api', {
  getSetting: (k) => settings[k],
  setSetting: (k, v) => { settings[k] = v; ipcRenderer.sendSync('settings:set', k, v); },
  openFiles: () => ipcRenderer.invoke('dialog:openFiles'),
  openFolder: () => ipcRenderer.invoke('dialog:openFolder'),
  saveAs: (p) => ipcRenderer.invoke('dialog:saveAs', p),
  readDir: (d) => ipcRenderer.invoke('fs:readDir', d),
  createEntry: (d, n, isDir) => ipcRenderer.invoke('fs:create', d, n, isDir),
  renameEntry: (p, n) => ipcRenderer.invoke('fs:rename', p, n),
  exists: (p) => ipcRenderer.invoke('fs:exists', p),
  stat: (p) => ipcRenderer.invoke('fs:stat', p),
  readFile:(p) => ipcRenderer.invoke('fs:readFile', p),
  writeFile: (p, c) => ipcRenderer.invoke('fs:writeFile', p, c),
  saveImage: (docPath, name, data) => ipcRenderer.invoke('fs:saveImage', docPath, name, data),
  confirm: (m, b) => ipcRenderer.invoke('app:confirm', m, b),
  about: (t, d, ok) => ipcRenderer.invoke('app:about', t, d, ok),
  quit: () => ipcRenderer.invoke('app:quit'),
  argvFiles: () => ipcRenderer.invoke('app:argvFiles'),
  onRequestClose: (cb) => ipcRenderer.on('app:request-close', cb),
  setZoom: (f) => webFrame.setZoomFactor(f),
  pathForFile: (f) => webUtils.getPathForFile(f),
});
