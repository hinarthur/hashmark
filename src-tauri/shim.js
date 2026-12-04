// Provides window.api (the bridge the frontend uses for files, dialogs, settings) on top of Tauri.
(() => {
  const T = window.__TAURI__;
  const inv = (c, a, o) => T.core.invoke(c, a, o);
  const S = window.__HM_SETTINGS__ || {};
  const MD = [{ name: 'Markdown', extensions: ['md', 'markdown', 'txt'] }];

  window.api = {
    getSetting: (k) => S[k],
    setSetting: (k, v) => { S[k] = v; inv('set_setting', { key: k, value: v }); },
    openFiles: async () => (await T.dialog.open({ multiple: true, filters: [...MD, { name: 'All', extensions: ['*'] }] })) || [],
    openFolder: async () => (await T.dialog.open({ directory: true })) || null,
    saveAs: async (p) => (await T.dialog.save({ defaultPath: p, filters: [{ name: 'Markdown', extensions: ['md'] }] })) || null,
    readDir: (dir) => inv('read_dir', { dir }),
    createEntry: (dir, name, isDir) => inv('create_entry', { dir, name, isDir: !!isDir }),
    renameEntry: (oldPath, name) => inv('rename_entry', { oldPath, name }),
    exists: (path) => inv('exists', { path }),
    stat: (path) => inv('stat', { path }),
    readFile: (path) => inv('read_file', { path }),
    writeFile: (path, content) => inv('write_file', { path, content }),
    saveImage: (docPath, name, data) => inv('save_image', data, { headers: { 'x-doc-path': encodeURIComponent(docPath), 'x-name': encodeURIComponent(name) } }),
    // Returns the index of the clicked button (0 = first). Cancel / closing the dialog = last button.
    confirm: async (message, buttons) => {
      const b = buttons || ['Save', "Don't Save", 'Cancel'];
      const opts = { title: 'Hashmark', kind: 'info' };
      if (b.length >= 3) opts.buttons = { yes: b[0], no: b[1], cancel: b[2] };
      else if (b.length === 2) opts.buttons = { ok: b[0], cancel: b[1] };
      else opts.buttons = { ok: b[0] };
      const r = await T.dialog.message(message, opts);
      const i = b.indexOf(r);
      return i >= 0 ? i : b.length - 1;
    },
    about: async (title, detail, ok) => {
      const v = await T.app.getVersion();
      const chk = (S.lang || 'en') === 'zh' ? '檢查更新' : 'Check for updates';
      const r = await T.dialog.message(detail, { title: `${title} ${v}`, buttons: { yes: chk, no: ok || 'OK' } });
      if (r === chk) window.__HM_CHECK_UPDATE__?.();
    },
    quit: () => inv('quit'),
    argvFiles: () => inv('argv_files'),
    onRequestClose: (cb) => T.event.listen('app:request-close', () => cb()),
    setZoom: (f) => T.webview.getCurrentWebview().setZoom(f),
    pathForFile: () => null, // OS file drops deliver real paths via "native-file-drop" instead
  };

  // OS file drops (real paths) and files forwarded from a second launch.
  const openPaths = (paths) => window.dispatchEvent(new CustomEvent('native-file-drop', { detail: paths }));
  T.webview.getCurrentWebview().onDragDropEvent((e) => { if (e.payload.type === 'drop') openPaths(e.payload.paths); });
  T.event.listen('app:open-files', (e) => openPaths(e.payload || []));

  /* ---------- update check (GitHub Releases) ---------- */
  const REPO = 'hinarthur/hashmark';
  const parts = (v) => String(v).replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const isNewer = (a, b) => { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
  async function checkForUpdate(manual) {
    const dbg = (m) => T.dialog.message(m, { title: 'Hashmark – update check', kind: 'warning' });
    let step = 'start';
    try {
      step = 'fetch';
      const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(10000) });
      if (!res.ok) { await dbg(`GitHub API HTTP ${res.status} ${res.statusText}`); return; }
      step = 'parse';
      const rel = await res.json();
      const latest = String(rel.tag_name || '');
      step = 'version';
      const cur = await T.app.getVersion();
      if (!latest || !isNewer(latest, cur) || (S.skipVersion === latest && !manual)) {
        if (manual) await dbg(`No update.
current=${cur}
latest=${latest}
skipVersion=${S.skipVersion || '(none)'}`);
        return;
      }
      step = 'dialog';
      const zh = (S.lang || 'en') === 'zh';
      const labels = zh ? ['前往下載', '稍後', '略過此版本'] : ['Download', 'Later', 'Skip this version'];
      const r = await T.dialog.message(
        (zh ? `Hashmark 有新版本 ${latest}` : `A new version of Hashmark is available: ${latest}`) + '\n' + (zh ? `目前版本：${cur}` : `Current version: ${cur}`),
        { title: 'Hashmark', kind: 'info', buttons: { yes: labels[0], no: labels[1], cancel: labels[2] } });
      if (r === labels[0]) await T.opener.openUrl(rel.html_url);
      else if (r === labels[2]) window.api.setSetting('skipVersion', latest);
    } catch (e) { try { await dbg(`Update check failed at "${step}":
${e && (e.stack || e.message || e)}`); } catch { /* ignore */ } }
  }
  // DEBUG: failures are shown in a dialog (previously silent). Revert to silent once the cause is found.
  if (window.__HM_PROD__) setTimeout(() => checkForUpdate(false), 4000);
  window.__HM_CHECK_UPDATE__ = () => checkForUpdate(true);
})();
