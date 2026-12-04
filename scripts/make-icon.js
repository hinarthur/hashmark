// One-off tool; Electron is no longer a project dependency. Run with: npx -y electron scripts/make-icon.js   -> build/icon.png + build/icon.ico
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..', 'build');
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const svg = fs.readFileSync(path.join(root, 'icon.svg'), 'utf8');
  const sizes = [256, 128, 64, 48, 32, 16];
  const win = new BrowserWindow({ show: false, width: 300, height: 300, webPreferences: { offscreen: false } });
  await win.loadURL('data:text/html,<body></body>');
  const pngs = [];
  for (const s of sizes) {
    const b64 = await win.webContents.executeJavaScript(`new Promise((res) => {
      const img = new Image();
      img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = ${s};
        const x = c.getContext('2d'); x.drawImage(img, 0, 0, ${s}, ${s}); res(c.toDataURL('image/png').split(',')[1]); };
      img.src = 'data:image/svg+xml;base64,' + ${JSON.stringify(Buffer.from(svg).toString('base64'))};
    })`);
    pngs.push(Buffer.from(b64, 'base64'));
  }
  fs.writeFileSync(path.join(root, 'icon.png'), pngs[0]);
  // ICO with embedded PNGs
  const head = Buffer.alloc(6); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let offset = 6 + 16 * sizes.length;
  const dir = sizes.map((s, i) => {
    const e = Buffer.alloc(16);
    e[0] = s === 256 ? 0 : s; e[1] = s === 256 ? 0 : s; e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(pngs[i].length, 8); e.writeUInt32LE(offset, 12); offset += pngs[i].length; return e;
  });
  fs.writeFileSync(path.join(root, 'icon.ico'), Buffer.concat([head, ...dir, ...pngs]));
  app.exit(0);
});
