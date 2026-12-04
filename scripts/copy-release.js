// Copy the built Tauri exe to release/Hashmark.exe (the name used for GitHub releases).
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const src = path.join(root, 'src-tauri', 'target', 'release', 'hashmark.exe');
const outDir = path.join(root, 'release');
fs.mkdirSync(outDir, { recursive: true });
fs.copyFileSync(src, path.join(outDir, 'Hashmark.exe'));
console.log('release/Hashmark.exe  ' + (fs.statSync(src).size / 1048576).toFixed(1) + ' MB');
