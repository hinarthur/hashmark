import { EditorView } from '@codemirror/view';
import { openSearchPanel } from '@codemirror/search';
import { createState, applyExternalText, External, FORMATS, setHeading, headingLevelAt } from './editor.js';
import { createPreview, setImageBase } from './preview.js';
import { insertTable, tableOp } from './table.js';
import { ICONS, VIEW_ICONS, TOOL_ICONS } from './icons.js';
import { EMOJI_GROUPS } from './emoji.js';
import { t, t as tr, setLang, getLang, applyStatic } from './i18n.js';

const $ = (s) => document.querySelector(s);
const api = window.api;
const LS = {
  get: (k, d) => api.getSetting(k) ?? d,
  set: (k, v) => api.setSetting(k, v),
};

const state = { tabs: [], active: null, view: LS.get('view', 'split'), folder: null, nextId: 1, untitled: 1, lastPane: 'editor' };
const base = (p) => p.split(/[\\/]/).pop();

/* ---------- theme ---------- */
function setTheme(th) {
  document.documentElement.dataset.theme = th;
  $('#btn-theme').textContent = th === 'dark' ? '☀️' : '🌙';
  LS.set('theme', th);
}
setTheme(LS.get('theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
$('#btn-theme').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

/* ---------- editor + preview ---------- */
let outlineTimer, previewTimer;
const cmView = new EditorView({
  state: createState(''),
  parent: $('#pane-editor'),
  dispatch(tr) {
    cmView.update([tr]);
    if (tr.docChanged || tr.selection) updateStatus();
    if (!tr.docChanged) return;
    const tab = activeTab();
    if (!tab) return;
    tab.text = cmView.state.doc.toString();
    markDirty(tab);
    clearTimeout(outlineTimer);
    outlineTimer = setTimeout(renderOutline, 200);
    if (!tr.annotation(External) && state.view !== 'editor') {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(() => preview.setMarkdown(tab.text), 250);
    }
  },
});

const preview = createPreview($('#preview-host'), (md) => {
  const tab = activeTab();
  if (!tab || md === tab.text) return;
  clearTimeout(previewTimer);
  applyExternalText(cmView, md); // dispatch updates tab.text + dirty
});

$('#pane-editor').addEventListener('focusin', () => { state.lastPane = 'editor'; updateTableBar(); });
$('#pane-preview').addEventListener('focusin', () => { state.lastPane = 'preview'; updateTableBar(); });

function updateStatus() {
  const sel = cmView.state.selection.main;
  const ln = cmView.state.doc.lineAt(sel.head);
  $('#st-pos').textContent = activeTab() ? t('pos', ln.number, sel.head - ln.from + 1, cmView.state.doc.lines) : '';
  $('#st-path').textContent = activeTab()?.path || '';
  updateCount();
  syncHeading();
}

// Word / character count + reading time (CJK counted per character). The whole-document
// count is debounced; a non-empty selection is counted immediately.
const CJK_RE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff]/g;
const WORD_RE = /[A-Za-z0-9\u00c0-\u024f]+(?:['’-][A-Za-z0-9\u00c0-\u024f]+)*/g;
function countText(s) {
  const cjk = (s.match(CJK_RE) || []).length;
  const lat = (s.match(WORD_RE) || []).length;
  return { w: cjk + lat, c: s.replace(/\s/g, '').length, min: cjk / 400 + lat / 220 };
}
let statDoc = null, statVal = null, statTimer;
function updateCount() {
  const el = $('#st-count');
  if (!activeTab()) { el.textContent = ''; return; }
  const st = cmView.state, sel = st.selection.main;
  if (!sel.empty) {
    const x = countText(st.sliceDoc(sel.from, sel.to));
    el.textContent = t('statsSel', x.w, x.c);
    return;
  }
  if (statDoc !== st.doc) {
    clearTimeout(statTimer);
    statTimer = setTimeout(() => { statDoc = cmView.state.doc; statVal = countText(statDoc.toString()); updateCount(); }, statVal ? 250 : 0);
  }
  el.textContent = statVal ? t('stats', statVal.w, statVal.c, statVal.w ? Math.max(1, Math.ceil(statVal.min)) : 0) : '';
}

/* ---------- views ---------- */
function setView(v) {
  state.view = v;
  LS.set('view', v);
  $('#panes').dataset.view = v;
  document.querySelectorAll('#views button').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  const tab = activeTab();
  if (tab && v !== 'editor') preview.setMarkdown(tab.text);
  if (v === 'preview') state.lastPane = 'preview';
  if (v === 'editor') state.lastPane = 'editor';
  updateTableBar();
}
document.querySelectorAll('#views button').forEach((b) => {
  b.innerHTML = VIEW_ICONS[b.dataset.view];
  b.onclick = () => setView(b.dataset.view);
});

// proportional scroll sync in split view
// The pane under the pointer (wheel / drag) drives the other one, and the
// echo scroll event on the driven pane is ignored by comparing positions,
// so no scroll events are dropped (a frame-long lock made the follower lag).
const cmScroller = cmView.scrollDOM;
const pvScroller = $('#preview-host');
let driver = null;
const echo = new Map();
for (const [el, name] of [[cmScroller, 'editor'], [pvScroller, 'preview']]) {
  for (const ev of ['wheel', 'pointerdown', 'touchstart']) el.addEventListener(ev, () => (driver = name), { passive: true });
}
function syncScroll(from, to) {
  if (state.view !== 'split') return;
  const r = from.scrollTop / Math.max(1, from.scrollHeight - from.clientHeight);
  const target = Math.round(r * (to.scrollHeight - to.clientHeight));
  if (Math.abs(to.scrollTop - target) < 1) return;
  echo.set(to, target);
  to.scrollTop = target;
}
function onScroll(el, other, name) {
  const e = echo.get(el);
  if (e !== undefined) { echo.delete(el); if (Math.abs(el.scrollTop - e) < 2) return; }
  if ((driver || state.lastPane) === name) syncScroll(el, other);
}
cmScroller.addEventListener('scroll', () => onScroll(cmScroller, pvScroller, 'editor'), { passive: true });
pvScroller.addEventListener('scroll', () => onScroll(pvScroller, cmScroller, 'preview'), { passive: true });

/* ---------- tabs ---------- */
const activeTab = () => state.tabs.find((t) => t.id === state.active) || null;

function saveSession() {
  LS.set('session', { files: state.tabs.filter((t) => t.path).map((t) => t.path), active: activeTab()?.path || null, folder: state.folder });
}

/* ---------- inline rename ---------- */
function inlineRename(host, oldPath, prefix, onEnd) {
  const oldName = base(oldPath);
  const inp = document.createElement('input');
  inp.className = 'rename-input';
  inp.value = oldName;
  host.textContent = '';
  host.classList.add('renaming');
  if (prefix) { const pf = document.createElement('span'); pf.textContent = prefix; pf.style.flex = 'none'; host.appendChild(pf); }
  host.appendChild(inp);
  for (const ev of ['click', 'dblclick', 'mousedown', 'auxclick']) inp.addEventListener(ev, (e) => e.stopPropagation());
  inp.focus();
  const dot = oldName.lastIndexOf('.');
  inp.setSelectionRange(0, dot > 0 ? dot : oldName.length);
  let done = false;
  const t0 = Date.now();
  const finish = async (ok) => {
    if (done) return;
    done = true;
    const v = inp.value.trim();
    inp.remove();
    if (ok && v && v !== oldName) {
      try { await renamePath(oldPath, v); } catch { alert(t('renameFail')); }
    }
    onEnd();
  };
  inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); };
  // the click that opened the file/tab may steal focus right after we start; take it back
  inp.onblur = () => {
    if (!done && Date.now() - t0 < 500) { setTimeout(() => { if (!done) inp.focus(); }, 0); return; }
    finish(true);
  };
}
async function renamePath(oldPath, newName) {
  const np = await api.renameEntry(oldPath, newName);
  const sepIn = (p) => p.startsWith(oldPath + '\\') || p.startsWith(oldPath + '/');
  for (const tb of state.tabs) {
    if (!tb.path) continue;
    if (tb.path === oldPath) { tb.path = np; tb.name = base(np); }
    else if (sepIn(tb.path)) tb.path = np + tb.path.slice(oldPath.length);
  }
  const moved = [...expanded].filter((p) => p === oldPath || sepIn(p));
  for (const p of moved) { expanded.delete(p); expanded.add(np + p.slice(oldPath.length)); }
  for (const tb of state.tabs) {
    if (!tb.expanded) continue;
    for (const p of [...tb.expanded]) if (p === oldPath || sepIn(p)) { tb.expanded.delete(p); tb.expanded.add(np + p.slice(oldPath.length)); }
  }
  if (selDir && (selDir === oldPath || sepIn(selDir))) selDir = np + selDir.slice(oldPath.length);
  saveSession();
}

function renderTabs() {
  if (document.querySelector('#tabs .rename-input')) return;
  const el = $('#tabs');
  el.innerHTML = '';
  for (const t of state.tabs) {
    const d = document.createElement('div');
    d.className = 'tab' + (t.id === state.active ? ' active' : '');
    d.title = t.path || t.name;
    d.innerHTML = `<span class="dot">${t.dirty ? '●' : ''}</span><span></span><span class="x">✕</span>`;
    d.children[1].textContent = t.name;
    d.onclick = () => switchTab(t.id);
    d.onauxclick = (e) => e.button === 1 && closeTab(t.id);
    d.ondblclick = () => startTabRename(t);
    d.oncontextmenu = (e) => { e.preventDefault(); if (t.path) showCtxMenu(e, [[tr('rename'), () => startTabRename(t)]]); };
    d.querySelector('.x').onclick = (e) => { e.stopPropagation(); closeTab(t.id); };
    el.appendChild(d);
  }
  $('#panes').classList.toggle('notabs', state.tabs.length === 0);
  document.title = (activeTab() ? activeTab().name + (activeTab().dirty ? ' ●' : '') + ' - ' : '') + 'Hashmark';
}

/* ---------- autosave ---------- */
const autosaveBox = $('#autosave');
autosaveBox.checked = LS.get('autosave', true) !== false;
autosaveBox.onchange = () => { LS.set('autosave', autosaveBox.checked); if (autosaveBox.checked) state.tabs.forEach(scheduleAutosave); };
const autosaveTimers = new Map();
function scheduleAutosave(tab) {
  clearTimeout(autosaveTimers.get(tab.id));
  if (!autosaveBox.checked || !tab.path || !tab.dirty) return;
  autosaveTimers.set(tab.id, setTimeout(async () => {
    if (!autosaveBox.checked || !tab.dirty || !state.tabs.includes(tab)) return;
    try { await saveTab(tab, false, true); } catch (e) { console.error('autosave failed', e); }
  }, 1000));
}
window.addEventListener('blur', () => state.tabs.forEach((tb) => { if (tb.dirty && tb.path && autosaveBox.checked) saveTab(tb, false, true).catch(() => {}); }));

function markDirty(tab) {
  if (!tab.dirty) { tab.dirty = tab.text !== tab.saved; if (tab.dirty) renderTabs(); }
  else if (tab.text === tab.saved) { tab.dirty = false; renderTabs(); }
  scheduleAutosave(tab);
}

function switchTab(id) {
  const cur = activeTab();
  if (cur) { cur.cm = cmView.state; cur.pvScroll = pvScroller.scrollTop; cur.expanded = new Set(expanded); }
  state.active = id;
  const tab = activeTab();
  // each tab remembers its own expanded folders in the file tree
  expanded.clear();
  if (tab?.expanded) for (const x of tab.expanded) expanded.add(x);
  if (tab) {
    cmView.setState(tab.cm || createState(tab.text));
    preview.setMarkdown(tab.text);
    cmView.focus();
  } else {
    cmView.setState(createState(''));
    preview.setMarkdown('');
  }
  renderTabs(); renderOutline(); updateStatus(); markCurrentFile(); saveSession();
  revealCurrent();
}

let toastEl = null, toastTimer = 0;
function toast(msg) {
  if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; document.body.appendChild(toastEl); }
  toastEl.textContent = msg; toastEl.title = msg;
  requestAnimationFrame(() => toastEl.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 4000);
}

async function openPath(p) {
  const existing = state.tabs.find((t) => t.path === p);
  if (existing) return switchTab(existing.id);
  let text;
  try { text = await api.readFile(p); } catch (e) { if (await api.exists(p)) alert(t('cantOpen') + p); else toast(t('fileMissing') + base(p)); return; }
  text = text.replace(/^﻿/, '');
  const tab = { id: state.nextId++, path: p, name: base(p), text, saved: text, dirty: false, cm: null, mtime: (await api.stat(p))?.mtimeMs ?? null };
  // replace an untouched empty untitled tab
  const cur = activeTab();
  if (cur && !cur.path && !cur.dirty && cur.text === '') state.tabs.splice(state.tabs.indexOf(cur), 1, tab);
  else state.tabs.push(tab);
  state.active = null;
  switchTab(tab.id);
}

function newTab() {
  const tab = { id: state.nextId++, path: null, name: `${t('untitled')}${state.untitled++}`, text: '', saved: '', dirty: false, cm: null };
  state.tabs.push(tab);
  switchTab(tab.id);
}

/* ---------- external changes (other programs / other computers) ---------- */
function reloadTab(tab, text, mtime) {
  tab.saved = text; tab.dirty = false; tab.mtime = mtime;
  if (tab.id === state.active) {
    applyExternalText(cmView, text); // minimal diff keeps cursor/scroll; updates tab.text
    tab.text = text;
    if (state.view !== 'editor') preview.setMarkdown(text);
    renderOutline(); updateStatus();
  } else { tab.text = text; tab.cm = null; }
  renderTabs();
}

// Returns true when it is safe to write the tab to disk (no external change, or the user chose to overwrite).
// fromSave: manual save (asks "overwrite?"); otherwise asks "reload or keep mine?" only when there are local edits.
async function handleExternal(tab, fromSave = false) {
  if (!tab.path || tab.checking) return false;
  tab.checking = true;
  try {
    const st = await api.stat(tab.path);
    if (!st || st.mtimeMs === tab.mtime) return true;
    let disk;
    try { disk = (await api.readFile(tab.path)).replace(/^﻿/, ''); } catch { return false; }
    if (disk === tab.saved) { tab.mtime = st.mtimeMs; return true; } // touched, content identical
    if (!tab.dirty) { reloadTab(tab, disk, st.mtimeMs); return false; }
    if (fromSave) {
      const r = await api.confirm(t('conflictSave', tab.name), [t('btnOverwrite'), t('btnReloadDisk'), t('btnCancel')]);
      if (r === 0) { tab.mtime = st.mtimeMs; return true; }
      if (r === 1) reloadTab(tab, disk, st.mtimeMs);
      return false;
    }
    const r = await api.confirm(t('conflict', tab.name), [t('btnReload'), t('btnKeep')]);
    if (r === 0) reloadTab(tab, disk, st.mtimeMs); else tab.mtime = st.mtimeMs;
    return false;
  } finally { tab.checking = false; }
}

let polling = false;
async function pollExternal() {
  if (polling) return;
  polling = true;
  try { for (const tab of [...state.tabs]) if (tab.path && state.tabs.includes(tab)) await handleExternal(tab); }
  finally { polling = false; }
}
setInterval(pollExternal, 1500); // polling also works on network shares where fs.watch is unreliable
window.addEventListener('focus', () => {
  pollExternal();
  if (state.folder && !document.querySelector('#panel-files .tree-new')) refreshTree();
});

async function saveTab(tab, as = false, auto = false) {
  let p = tab.path;
  if (!p || as) {
    p = await api.saveAs(tab.path || tab.name.replace(/[^\w一-鿿-]/g, '_') + '.md');
    if (!p) return false;
  } else if (!(await handleExternal(tab, !auto))) return false;
  await api.writeFile(p, tab.text);
  tab.mtime = (await api.stat(p))?.mtimeMs ?? null;
  tab.path = p; tab.name = base(p); tab.saved = tab.text; tab.dirty = false;
  renderTabs(); updateStatus(); saveSession(); markCurrentFile();
  if (state.folder) refreshTree();
  return true;
}

// returns false if the user cancelled
async function confirmDiscard(tab) {
  if (!tab.dirty) return true;
  const r = await api.confirm(t('confirm', tab.name), [t('btnSave'), t('btnDiscard'), t('btnCancel')]);
  if (r === 0) return saveTab(tab);
  return r === 1;
}

async function closeTab(id) {
  const tab = state.tabs.find((t) => t.id === id);
  if (!(await confirmDiscard(tab))) return;
  const i = state.tabs.indexOf(tab);
  state.tabs.splice(i, 1);
  if (state.active === id) {
    state.active = null;
    switchTab(state.tabs[Math.min(i, state.tabs.length - 1)]?.id ?? null);
  } else { renderTabs(); saveSession(); }
}

api.onRequestClose(async () => {
  for (const t of state.tabs) {
    if (!(await confirmDiscard(t))) return;
  }
  api.quit();
});

/* ---------- sidebar ---------- */
document.querySelectorAll('#side-tabs button').forEach((b) => (b.onclick = () => showPanel(b.dataset.panel)));
function showPanel(name) {
  document.querySelectorAll('#side-tabs button').forEach((x) => x.classList.toggle('active', x.dataset.panel === name));
  $('#panel-files').classList.toggle('hidden', name !== 'files');
  $('#panel-outline').classList.toggle('hidden', name !== 'outline');
}
$('#btn-sidebar').onclick = () => $('#sidebar').classList.toggle('collapsed');

/* ---------- file tree ---------- */
const expanded = new Set();
let selDir = null;
let treeSel = null, treeFocus = false; // last clicked tree path / whether the tree was the last thing clicked
document.addEventListener('mousedown', (e) => { treeFocus = !!e.target.closest?.('#panel-files'); }, true);
function startRowRename(row, it) {
  if (row.querySelector('.rename-input')) return;
  const txt = row.textContent;
  inlineRename(row, it.path, txt.slice(0, txt.length - it.name.length), () => { renderTabs(); refreshTree(); });
}
function startTabRename(tab) {
  if (!tab?.path) return;
  const i = state.tabs.indexOf(tab);
  const host = $('#tabs').children[i]?.children[1];
  if (host) inlineRename(host, tab.path, '', () => { renderTabs(); markCurrentFile(); if (state.folder) refreshTree(); });
}
function showCtxMenu(e, items) {
  document.querySelector('body > .recent-menu')?.remove();
  const menu = document.createElement('div');
  menu.className = 'recent-menu';
  menu.style.minWidth = '120px';
  for (const [label, fn] of items) {
    const c = document.createElement('div');
    c.textContent = label;
    c.onclick = () => setTimeout(fn, 0);
    menu.appendChild(c);
  }
  menu.style.left = Math.min(e.clientX, innerWidth - 140) + 'px';
  menu.style.top = e.clientY + 'px';
  document.body.appendChild(menu);
}
window.addEventListener('keydown', (e) => {
  if (e.key !== 'F2' || e.target.closest?.('.rename-input')) return;
  e.preventDefault();
  if (treeFocus && treeSel) {
    const row = [...document.querySelectorAll('#panel-files .row')].find((r) => r.dataset.path === treeSel);
    if (row) { row.ondblclick(); return; }
  }
  startTabRename(activeTab());
});
async function buildList(dir) {
  const ul = document.createElement('ul');
  let items = [];
  try { items = await api.readDir(dir); } catch {}
  for (const it of items) {
    const li = document.createElement('li');
    const row = document.createElement('div');
    row.className = 'row';
    row.dataset.path = it.path;
    row.textContent = (it.isDir ? '📁 ' : '📄 ') + it.name;
    li.appendChild(row);
    row.ondblclick = () => startRowRename(row, it);
    row.oncontextmenu = (e) => {
      e.preventDefault();
      treeSel = it.path; treeFocus = true;
      showCtxMenu(e, [[t('rename'), () => startRowRename(row, it)]]);
    };
    row.addEventListener('mousedown', () => { treeSel = it.path; });
    if (it.isDir) {
      let child = null;
      const open = async () => {
        child = await buildList(it.path);
        li.appendChild(child);
        row.textContent = '📂 ' + it.name;
        expanded.add(it.path);
      };
      row.onclick = async () => {
        selDir = it.path;
        document.querySelectorAll('#panel-files .row.seldir').forEach((r) => r.classList.remove('seldir'));
        row.classList.add('seldir');
        if (child) { child.remove(); child = null; row.textContent = '📁 ' + it.name; expanded.delete(it.path); return; }
        await open();
      };
      if (expanded.has(it.path)) await open();
      if (selDir === it.path) row.classList.add('seldir');
    } else row.onclick = () => openPath(it.path);
    ul.appendChild(li);
  }
  return ul;
}

function addEntry(isDir) {
  if (!state.folder) return;
  const target = selDir || state.folder;
  const wrap = $('#panel-files .tree');
  if (!wrap || wrap.querySelector('.tree-new')) return;
  const inp = document.createElement('input');
  inp.className = 'tree-new';
  inp.placeholder = t('namePh');
  wrap.querySelector('.tree-actions').after(inp);
  inp.focus();
  let done = false;
  const finish = async (ok) => {
    if (done) return;
    done = true;
    const name = inp.value;
    inp.remove();
    if (!ok || !name.trim()) return;
    try {
      const p = await api.createEntry(target, name, isDir);
      expanded.add(target);
      await refreshTree();
      if (!isDir) await openPath(p);
    } catch { alert(t('createFail')); }
  };
  inp.onkeydown = (e) => { if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); };
  inp.onblur = () => finish(true);
}

async function refreshTree() {
  const panel = $('#panel-files');
  if (panel.querySelector('.rename-input')) return;
  if (!state.folder) { panel.innerHTML = '<div class="empty">' + t('noFolder') + '</div>'; renderRecentInPanel(panel); return; }
  const wrap = document.createElement('div');
  wrap.className = 'tree';
  const head = document.createElement('div');
  head.className = 'tree-actions';
  const ttl = document.createElement('span');
  ttl.className = 'ttl';
  ttl.textContent = '📂 ' + base(state.folder);
  ttl.title = state.folder;
  const bf = document.createElement('button');
  bf.textContent = '📄+'; bf.title = t('addFile'); bf.onmousedown = (e) => e.preventDefault(); bf.onclick = () => addEntry(false);
  const bd = document.createElement('button');
  bd.textContent = '📁+'; bd.title = t('addDir'); bd.onmousedown = (e) => e.preventDefault(); bd.onclick = () => addEntry(true);
  head.append(ttl, bf, bd);
  wrap.appendChild(head);
  wrap.appendChild(await buildList(state.folder));
  panel.innerHTML = '';
  panel.appendChild(wrap);
  markCurrentFile();
}
function markCurrentFile() {
  const p = activeTab()?.path;
  document.querySelectorAll('#panel-files .row').forEach((r) => r.classList.toggle('current', !!p && r.dataset.path === p));
}
// expand the current file's ancestor folders in the tree and scroll it into view
let revealing = false;
async function revealCurrent() {
  const p = activeTab()?.path;
  if (!p || !state.folder || revealing) return;
  const BS = String.fromCharCode(92);
  const root = state.folder.split(BS).join('/').replace(/\/+$/, '');
  const np = p.split(BS).join('/');
  if (!np.toLowerCase().startsWith(root.toLowerCase() + '/')) return;
  revealing = true;
  try {
    const sepCh = state.folder.includes(BS) ? BS : '/';
    const parts = np.slice(root.length + 1).split('/');
    const rootN = state.folder.replace(/[\\/]+$/, '');
    parts.pop();
    let cur = rootN, changed = false;
    for (const part of parts) { cur += sepCh + part; if (!expanded.has(cur)) { expanded.add(cur); changed = true; } }
    const rowFor = () => [...document.querySelectorAll('#panel-files .row')].find((r) => r.dataset.path === p);
    if (changed || !rowFor()) await refreshTree();
    markCurrentFile();
    rowFor()?.scrollIntoView({ block: 'nearest' });
  } finally { revealing = false; }
}
async function openFolder(dir) {
  if (!dir) dir = await api.openFolder();
  if (!dir) return;
  if (dir !== state.folder) { expanded.clear(); selDir = null; for (const tb of state.tabs) tb.expanded = null; }
  state.folder = dir;
  pushRecent(dir);
  saveSession();
  await refreshTree();
  showPanel('files');
}

/* ---------- recent folders ---------- */
const getRecent = () => LS.get('recentFolders', []);
function pushRecent(dir) {
  LS.set('recentFolders', [dir, ...getRecent().filter((d) => d !== dir)].slice(0, 10));
}
function renderRecentInPanel(panel) {
  const list = getRecent();
  if (!list.length) return;
  const box = document.createElement('div');
  box.className = 'recent-menu';
  box.style.cssText = 'position:static;box-shadow:none;margin:4px;max-width:none';
  const h = document.createElement('div'); h.className = 'dim'; h.textContent = t('recent'); box.appendChild(h);
  for (const d of list) {
    const r = document.createElement('div');
    r.textContent = '📁 ' + base(d); r.title = d; r.onclick = () => openRecent(d);
    box.appendChild(r);
  }
  panel.appendChild(box);
}
async function openRecent(dir) {
  if (!(await api.exists(dir))) {
    LS.set('recentFolders', getRecent().filter((d) => d !== dir));
    toast(t('fileMissing') + base(dir));
    return;
  }
  openFolder(dir);
}
$('#btn-recent').onclick = (e) => {
  e.stopPropagation();
  const old = document.querySelector('body > .recent-menu');
  if (old) { old.remove(); return; }
  const menu = document.createElement('div');
  menu.className = 'recent-menu';
  const list = getRecent();
  if (!list.length) { const n = document.createElement('div'); n.className = 'dim'; n.textContent = t('noRecent'); menu.appendChild(n); }
  for (const d of list) {
    const r = document.createElement('div');
    r.textContent = '📁 ' + base(d) + '  —  ' + d; r.title = d;
    r.onclick = () => { menu.remove(); openRecent(d); };
    menu.appendChild(r);
  }
  if (list.length) {
    menu.appendChild(document.createElement('hr'));
    const c = document.createElement('div'); c.textContent = t('clearRecent');
    c.onclick = () => { LS.set('recentFolders', []); menu.remove(); if (!state.folder) refreshTree(); };
    menu.appendChild(c);
  }
  const rc = e.currentTarget.getBoundingClientRect();
  menu.style.left = rc.left + 'px'; menu.style.top = rc.bottom + 2 + 'px';
  document.body.appendChild(menu);
};
document.addEventListener('click', () => document.querySelector('body > .recent-menu')?.remove());

/* ---------- outline ---------- */
function parseHeadings(text) {
  const out = [];
  let fence = null;
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    const f = line.match(/^\s{0,3}(```+|~~~+)/);
    if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = null; return; }
    if (fence) return;
    const m = line.match(/^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (m) out.push({ level: m[1].length, title: m[2] || t('emptyHeading'), line: i + 1, index: out.length });
  });
  return out;
}

let headings = [];
const collapsed = new Set(); // keys of folded headings
function renderOutline() {
  const el = $('#panel-outline');
  const tab = activeTab();
  headings = tab ? parseHeadings(tab.text) : [];
  el.innerHTML = '';
  if (!headings.length) { el.innerHTML = '<div class="empty">' + t('noHeadings') + '</div>'; return; }
  const minLevel = Math.min(...headings.map((h) => h.level));
  const seen = {};
  let hideLevel = null;
  for (const h of headings) {
    const k = h.level + '|' + h.title;
    seen[k] = (seen[k] || 0) + 1;
    h.key = k + '|' + seen[k];
    if (hideLevel !== null) {
      if (h.level > hideLevel) continue;
      hideLevel = null;
    }
    const hasKids = headings[h.index + 1] && headings[h.index + 1].level > h.level;
    const folded = hasKids && collapsed.has(h.key);
    if (folded) hideLevel = h.level;
    const d = document.createElement('div');
    d.className = 'ol-item';
    d.style.paddingLeft = 6 + (h.level - minLevel) * 14 + 'px';
    d.style.fontSize = Math.max(12, 15 - (h.level - 1)) + 'px';
    d.style.color = `var(--h${h.level})`;
    const arrow = document.createElement('span');
    arrow.className = 'ol-arrow' + (hasKids ? (folded ? ' folded' : ' open') : '');
    arrow.onclick = (e) => {
      e.stopPropagation();
      if (!hasKids) return;
      if (collapsed.has(h.key)) collapsed.delete(h.key); else collapsed.add(h.key);
      renderOutline();
    };
    d.append(arrow, document.createTextNode(h.title));
    d.title = h.title;
    d.dataset.line = h.line;
    d.dataset.idx = h.index;
    d.onclick = () => { if (!olJustDragged) gotoHeading(h); };
    d.onpointerdown = (e) => startOutlineDrag(e, h, d);
    el.appendChild(d);
  }
  highlightOutline();
}
let dragIdx = -1;
let olJustDragged = false;
// Pointer-based drag (not HTML5 DnD) so it keeps working when the host window intercepts native drag & drop (Tauri).
function startOutlineDrag(e, h, d) {
  if (e.button !== 0 || e.target.closest('.ol-arrow')) return;
  const panel = $('#panel-outline');
  const sx = e.clientX, sy = e.clientY;
  let active = false, ghost = null, drop = null, lastY = sy, raf = 0;
  const scrollLoop = () => {
    const r = panel.getBoundingClientRect();
    const edge = 36;
    if (lastY < r.top + edge) panel.scrollTop -= Math.ceil((r.top + edge - lastY) / 4);
    else if (lastY > r.bottom - edge) panel.scrollTop += Math.ceil((lastY - (r.bottom - edge)) / 4);
    raf = requestAnimationFrame(scrollLoop);
  };
  const updateTarget = (ev) => {
    clearDropMarks();
    drop = null;
    const t = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.ol-item');
    if (!t) return;
    const ti = +t.dataset.idx;
    const pos = dropPos(ti, ev, t);
    if (pos == null) return;
    t.classList.add(pos === 'before' ? 'drop-before' : 'drop-after');
    drop = { ti, pos };
  };
  const onMove = (ev) => {
    if (!active) {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
      active = true;
      dragIdx = h.index;
      d.classList.add('dragging');
      document.body.classList.add('ol-dragging');
      ghost = d.cloneNode(true);
      ghost.className = 'ol-ghost';
      ghost.style.width = d.offsetWidth + 'px';
      document.body.appendChild(ghost);
      raf = requestAnimationFrame(scrollLoop);
    }
    lastY = ev.clientY;
    ghost.style.transform = `translate(${ev.clientX + 12}px, ${ev.clientY + 8}px)`;
    updateTarget(ev);
  };
  const finish = (commit) => {
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    document.removeEventListener('pointercancel', onCancel);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('blur', onCancel);
    if (!active) return;
    cancelAnimationFrame(raf);
    ghost.remove();
    clearDropMarks();
    d.classList.remove('dragging');
    document.body.classList.remove('ol-dragging');
    olJustDragged = true;
    setTimeout(() => { olJustDragged = false; }, 0);
    const target = drop;
    drop = null;
    if (commit && target) moveSection(h.index, target.ti, target.pos);
    dragIdx = -1;
  };
  const onUp = () => finish(true);
  const onCancel = () => finish(false);
  const onKey = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); finish(false); } };
  document.addEventListener('pointermove', onMove);
  document.addEventListener('pointerup', onUp);
  document.addEventListener('pointercancel', onCancel);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('blur', onCancel);
}
function clearDropMarks() {
  document.querySelectorAll('.ol-item').forEach((e) => e.classList.remove('drop-before', 'drop-after'));
}
// 0-based line range [start, end) of the section headed by headings[i]
function sectionRange(i, totalLines) {
  const h = headings[i];
  let end = totalLines;
  for (let j = i + 1; j < headings.length; j++) {
    if (headings[j].level <= h.level) { end = headings[j].line - 1; break; }
  }
  return [h.line - 1, end];
}
function dropPos(targetIdx, e, el) {
  const total = cmView.state.doc.lines;
  const [s, en] = sectionRange(dragIdx, total);
  const tl = headings[targetIdx].line - 1;
  if (tl >= s && tl < en) return null; // inside own section
  const r = el.getBoundingClientRect();
  const pos = e.clientY < r.top + r.height / 2 ? 'before' : 'after';
  const ins = pos === 'before' ? tl : sectionRange(targetIdx, total)[1];
  if (ins === s || ins === en) return null; // no-op
  return pos;
}
function moveSection(from, to, pos) {
  const doc = cmView.state.doc;
  const lines = doc.toString().split('\n');
  const [s, en] = sectionRange(from, lines.length);
  const ins = pos === 'before' ? headings[to].line - 1 : sectionRange(to, lines.length)[1];
  if ((ins >= s && ins <= en)) return;
  const moved = lines.slice(s, en);
  const rest = lines.slice(0, s).concat(lines.slice(en));
  const at = ins > s ? ins - (en - s) : ins;
  rest.splice(at, 0, ...moved);
  const next = rest.join('\n');
  const old = doc.toString();
  let a = 0;
  while (a < old.length && a < next.length && old[a] === next[a]) a++;
  let b = old.length, c = next.length;
  while (b > a && c > a && old[b - 1] === next[c - 1]) { b--; c--; }
  cmView.dispatch({ changes: { from: a, to: b, insert: next.slice(a, c) } });
  if (state.view !== 'editor') preview.setMarkdown(activeTab().text);
}
function gotoHeading(h) {
  if (state.view !== 'preview') {
    const line = cmView.state.doc.line(Math.min(h.line, cmView.state.doc.lines));
    cmView.dispatch({ selection: { anchor: line.from }, effects: EditorView.scrollIntoView(line.from, { y: 'start', yMargin: 4 }) });
    if (state.view === 'editor') cmView.focus();
  }
  if (state.view !== 'editor') preview.scrollToHeading(h.index);
}
function highlightOutline() {
  if (!headings.length) return;
  const cur = cmView.state.doc.lineAt(cmView.state.selection.main.head).number;
  let idx = -1;
  headings.forEach((h, i) => { if (h.line <= cur) idx = i; });
  const items = [...document.querySelectorAll('.ol-item')];
  // if the current heading is hidden inside a folded section, mark the nearest visible one before it
  let shown = -1;
  items.forEach((e) => { if (+e.dataset.idx <= idx) shown = +e.dataset.idx; });
  items.forEach((e) => e.classList.toggle('current', +e.dataset.idx === shown));
}
cmView.dom.addEventListener('keyup', highlightOutline);
cmView.dom.addEventListener('mouseup', highlightOutline);

/* ---------- table bar ---------- */
const pvMode = () => state.view === 'preview' || (state.view === 'split' && state.lastPane === 'preview');
function updateTableBar() {
  document.querySelectorAll('.md-only').forEach((b) => b.classList.toggle('disabled', pvMode()));
}
document.querySelectorAll('[data-tb]').forEach((b) => {
  b.innerHTML = ICONS[b.dataset.tb];
  b.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus/selection
  b.onclick = () => {
    if (!activeTab()) return;
    const op = b.dataset.tb;
    if (pvMode()) {
      const c = preview.editor.chain().focus();
      switch (op) {
        case 'addRowAbove': c.addRowBefore().run(); break;
        case 'addRowBelow': c.addRowAfter().run(); break;
        case 'delRow': c.deleteRow().run(); break;
        case 'addColLeft': c.addColumnBefore().run(); break;
        case 'addColRight': c.addColumnAfter().run(); break;
        case 'delCol': c.deleteColumn().run(); break;
        case 'delTable': c.deleteTable().run(); break;
      }
    } else tableOp(cmView, op);
  };
});

/* table size picker: one button, grid pops up on click */
function doInsertTable(rows, cols) {
  if (pvMode()) preview.editor.chain().focus().insertTable({ rows, cols, withHeaderRow: true }).run();
  else insertTable(cmView, rows, cols);
}
const closeTablePop = () => document.getElementById('table-pop')?.remove();
const insBtn = document.querySelector('[data-tb="insert"]');
insBtn.onclick = (e) => {
  e.stopPropagation();
  if (document.getElementById('table-pop')) return closeTablePop();
  if (!activeTab()) return;
  const R = 8, C = 8;
  const pop = document.createElement('div');
  pop.id = 'table-pop';
  pop.addEventListener('mousedown', (ev) => ev.preventDefault());
  pop.addEventListener('click', (ev) => ev.stopPropagation());
  const head = document.createElement('div'); head.className = 'hd';
  const title = document.createElement('span'); title.textContent = t('table');
  const size = document.createElement('b'); head.append(title, size);
  const grid = document.createElement('div'); grid.className = 'tgrid';
  grid.style.gridTemplateColumns = `repeat(${C}, 1fr)`;
  const cells = [];
  const mark = (r, c) => { size.textContent = r + ' × ' + c; cells.forEach((x) => x.el.classList.toggle('on', x.r <= r && x.c <= c)); };
  for (let r = 1; r <= R; r++) for (let c = 1; c <= C; c++) {
    const el = document.createElement('div');
    el.onmouseenter = () => mark(r, c);
    el.onclick = () => { closeTablePop(); doInsertTable(r, c); };
    cells.push({ el, r, c }); grid.append(el);
  }
  mark(3, 3);
  pop.append(head, grid);
  document.body.append(pop);
  const rc = insBtn.getBoundingClientRect();
  pop.style.left = Math.min(rc.left, innerWidth - pop.offsetWidth - 8) + 'px';
  pop.style.top = rc.bottom + 4 + 'px';
};
document.addEventListener('click', closeTablePop);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTablePop(); });

/* ---------- toolbar / shortcuts ---------- */
for (const [id, svg] of Object.entries(TOOL_ICONS)) $('#btn-' + id).innerHTML = svg;
$('#btn-new').onclick = newTab;
$('#btn-open').onclick = async () => { for (const p of await api.openFiles()) await openPath(p); };
$('#btn-folder').onclick = () => openFolder();
$('#btn-save').onclick = () => activeTab() && saveTab(activeTab());

function openFind() {
  if (!activeTab()) return;
  if (state.view === 'preview') setView('split'); // search runs on the markdown source
  openSearchPanel(cmView);
}
$('#btn-find').onclick = openFind;

let zoom = 1;
function setZoom(z) {
  zoom = Math.min(3, Math.max(0.5, Math.round(z * 100) / 100));
  api.setZoom(zoom);
  $('#btn-zreset').textContent = Math.round(zoom * 100) + '%';
  LS.set('zoom', zoom);
}
setZoom(+LS.get('zoom', 1) || 1);
$('#btn-zin').onclick = () => setZoom(zoom + 0.1);
$('#btn-zout').onclick = () => setZoom(zoom - 0.1);
$('#btn-zreset').onclick = () => setZoom(1);
window.addEventListener('keydown', (e) => {
  if (!e.ctrlKey || e.altKey) return;
  if (e.key === '=' || e.key === '+') { e.preventDefault(); setZoom(zoom + 0.1); }
  else if (e.key === '-') { e.preventDefault(); setZoom(zoom - 0.1); }
  else if (e.key === '0') { e.preventDefault(); setZoom(1); }
});
window.addEventListener('wheel', (e) => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  setZoom(zoom + (e.deltaY < 0 ? 0.1 : -0.1));
}, { passive: false });

const lhSel = $('#lh-sel');
[1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.8, 2.0].forEach((v) => lhSel.add(new Option('↕ ' + v, v)));
const setLH = (v) => { document.documentElement.style.setProperty('--lh', v); lhSel.value = v; LS.set('lineHeight', v); };
setLH(String(LS.get('lineHeight', '1.4')));
if (!lhSel.value) setLH('1.4');
lhSel.onchange = () => { setLH(lhSel.value); cmView.requestMeasure(); };

// Ctrl+Shift+X: strikethrough in either pane (capture so CodeMirror/Tiptap don't also handle it)
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === 'KeyX') {
    e.preventDefault(); e.stopPropagation();
    document.querySelector('[data-fmt="strike"]').click();
  }
}, true);

/* ---------- text input dialog, links, images ---------- */
function askText(title, value = '') {
  return new Promise((resolve) => {
    const dlg = $('#ask'), inp = $('#ask-in');
    $('#ask-title').textContent = title;
    inp.value = value;
    dlg.returnValue = '';
    dlg.onclose = () => resolve(dlg.returnValue === 'ok' ? inp.value.trim() : null);
    $('#ask-cancel').onclick = () => dlg.close('cancel');
    dlg.showModal();
    inp.select();
  });
}

async function pvLink() {
  const ed = preview.editor;
  const url = await askText(t('linkUrl'), ed.getAttributes('link').href || 'https://');
  if (url === null) return;
  if (!url || url === 'https://') { ed.chain().focus().extendMarkRange('link').unsetLink().run(); return; }
  if (ed.state.selection.empty && !ed.isActive('link')) {
    ed.chain().focus().insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] }).run();
  } else ed.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
}

function insertImage(alt, src) {
  const url = src.replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');
  alt = alt.replace(/[\[\]\n]/g, ' ');
  if (pvMode()) preview.editor.chain().focus().insertContent({ type: 'image', attrs: { src: url, alt } }).run();
  else {
    const r = cmView.state.selection.main;
    const text = `![${alt}](${url})`;
    cmView.dispatch({ changes: { from: r.from, to: r.to, insert: text }, selection: { anchor: r.from + text.length } });
    cmView.focus();
  }
}
async function pvImage() {
  const url = await askText(t('imageUrl'), 'https://');
  if (url && url !== 'https://') insertImage('', url);
}

const IMG_EXT = /\.(png|jpe?g|gif|webp|svg|bmp)$/i;
const MIME_EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp', 'image/svg+xml': '.svg', 'image/bmp': '.bmp' };
async function insertImageFiles(files, pasted) {
  const tab = activeTab();
  if (!tab) return;
  if (!tab.path) { await api.confirm(t('imgNeedSave'), [t('btnOk')]); return; }
  for (const f of files) {
    const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
    const name = pasted || !IMG_EXT.test(f.name) ? `image-${stamp}${MIME_EXT[f.type] || '.png'}` : f.name;
    try {
      const rel = await api.saveImage(tab.path, name, new Uint8Array(await f.arrayBuffer()));
      insertImage(rel.replace(/^.*\//, '').replace(/\.[^.]+$/, ''), rel);
    } catch (err) { console.error(err); }
  }
}
// capture phase: keep CodeMirror / ProseMirror from handling image files themselves
window.addEventListener('paste', (e) => {
  const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
  if (!files.length || !activeTab() || !e.target.closest?.('#pane-editor, #pane-preview')) return;
  e.preventDefault(); e.stopPropagation();
  insertImageFiles(files, true);
}, true);
window.addEventListener('drop', (e) => {
  const files = [...(e.dataTransfer?.files || [])];
  if (!files.length || !files.every((f) => IMG_EXT.test(f.name))) return;
  e.preventDefault(); e.stopPropagation();
  insertImageFiles(files, false);
}, true);

/* ---------- emoji picker ---------- */
function insertEmoji(ch) {
  if (pvMode()) preview.editor.chain().focus().insertContent(ch).run();
  else {
    const r = cmView.state.selection.main;
    cmView.dispatch({ changes: { from: r.from, to: r.to, insert: ch }, selection: { anchor: r.from + ch.length } });
    cmView.focus();
  }
}
function closeEmoji() { document.getElementById('emoji-pop')?.remove(); }
$('#btn-emoji').addEventListener('mousedown', (e) => e.preventDefault());
$('#btn-emoji').onclick = (e) => {
  e.stopPropagation();
  if (document.getElementById('emoji-pop')) return closeEmoji();
  if (!activeTab()) return;
  const pop = document.createElement('div');
  pop.id = 'emoji-pop';
  pop.addEventListener('mousedown', (ev) => ev.preventDefault()); // keep editor selection
  pop.addEventListener('click', (ev) => ev.stopPropagation());
  const tabs = document.createElement('div'); tabs.className = 'tabs';
  const grid = document.createElement('div'); grid.className = 'grid';
  const search = document.createElement('input'); search.type = 'search'; search.placeholder = t('emojiSearch');
  const items = EMOJI_GROUPS.map(([icon, list]) => [icon, list.split('|').map((x) => { const i = x.indexOf(' '); return [x.slice(0, i), x.slice(i + 1)]; })]);
  const fill = (list) => grid.replaceChildren(...list.map(([ch, name]) => {
    const b = document.createElement('button'); b.textContent = ch; b.title = name;
    b.onclick = () => insertEmoji(ch); // stays open so several can be inserted; Esc / click outside closes
    return b;
  }));
  const show = (icon) => {
    LS.set('emojiTab', icon);
    search.value = '';
    tabs.childNodes.forEach((b) => b.classList.toggle('on', b.textContent === icon));
    fill(items.find((g) => g[0] === icon)[1]);
    grid.scrollTop = 0;
  };
  search.oninput = () => {
    const q = search.value.trim().toLowerCase();
    if (!q) return show(LS.get('emojiTab', '😀'));
    tabs.childNodes.forEach((b) => b.classList.remove('on'));
    fill(items.flatMap((g) => g[1]).filter(([, name]) => name.includes(q)));
    grid.scrollTop = 0;
  };
  search.addEventListener('mousedown', (ev) => ev.stopPropagation()); // allow focusing the input
  for (const [icon] of items) {
    const b = document.createElement('button'); b.textContent = icon; b.onclick = () => show(icon); tabs.append(b);
  }
  pop.append(search, tabs, grid);
  document.body.append(pop);
  const rc = e.currentTarget.getBoundingClientRect();
  pop.style.top = rc.bottom + 4 + 'px';
  pop.style.left = Math.max(4, Math.min(rc.left, innerWidth - pop.offsetWidth - 4)) + 'px';
  const saved = LS.get('emojiTab', '😀');
  show(items.some((g) => g[0] === saved) ? saved : '😀');
  setTimeout(() => {
    document.addEventListener('click', closeEmoji, { once: true });
    window.addEventListener('keydown', function esc(ev) { if (ev.key === 'Escape') { closeEmoji(); window.removeEventListener('keydown', esc, true); } }, true);
  });
};

/* ---------- symbol picker ---------- */
const SYMBOLS = [
  ['≥','greater or equal'],['≤','less or equal'],['>','greater'],['<','less'],['=','equal'],['≠','not equal'],['≈','approx'],['±','plus minus'],
  ['+','plus'],['-','minus'],['×','times'],['÷','divide'],['&','and'],['/','slash'],['|','bar'],['%','percent'],
  ['→','right arrow'],['←','left arrow'],['↑','up arrow'],['↓','down arrow'],['↔','left right arrow'],['⇒','double right'],['⇐','double left'],['⇔','double both'],
  ['↻','clockwise'],['↺','counterclockwise'],['∞','infinity'],['°','degree'],['√','root'],['∑','sum'],['∏','product'],['∫','integral'],
  ['∈','element of'],['∉','not element'],['∩','intersection'],['∪','union'],['⊂','subset'],['⊃','superset'],['∧','and'],['∨','or'],
  ['¬','not'],['∀','for all'],['∃','exists'],['∴','therefore'],['∵','because'],['π','pi'],['μ','mu'],['Δ','delta'],
  ['α','alpha'],['β','beta'],['γ','gamma'],['λ','lambda'],['θ','theta'],['σ','sigma'],['Ω','omega'],['Σ','Sigma'],
  ['©','copyright'],['®','registered'],['™','trademark'],['§','section'],['¶','pilcrow'],['†','dagger'],['•','bullet'],['…','ellipsis'],
  ['✓','check'],['✗','cross'],['★','star'],['☆','star outline'],['♥','heart'],['€','euro'],['£','pound'],['¥','yen'],
];
function insertSymbol(ch) {
  if (pvMode()) preview.editor.chain().focus().insertContent({ type: 'text', text: ch }).run();
  else insertEmoji(ch);
}
$('#btn-symbol').addEventListener('mousedown', (e) => e.preventDefault());
$('#btn-symbol').onclick = (e) => {
  e.stopPropagation();
  const had = document.getElementById('emoji-pop');
  closeEmoji();
  if (had?.classList.contains('sym')) return;
  if (!activeTab()) return;
  const pop = document.createElement('div');
  pop.id = 'emoji-pop'; pop.className = 'sym';
  pop.addEventListener('mousedown', (ev) => ev.preventDefault());
  pop.addEventListener('click', (ev) => ev.stopPropagation());
  const grid = document.createElement('div'); grid.className = 'grid';
  grid.style.height = 'auto';
  grid.replaceChildren(...SYMBOLS.map(([ch, name]) => {
    const b = document.createElement('button'); b.textContent = ch; b.title = name; b.onclick = () => insertSymbol(ch); return b;
  }));
  pop.append(grid);
  document.body.append(pop);
  const rc = e.currentTarget.getBoundingClientRect();
  pop.style.top = rc.bottom + 4 + 'px';
  pop.style.left = Math.max(4, Math.min(rc.left, innerWidth - pop.offsetWidth - 4)) + 'px';
  setTimeout(() => {
    document.addEventListener('click', closeEmoji, { once: true });
    window.addEventListener('keydown', function esc(ev) { if (ev.key === 'Escape') { closeEmoji(); window.removeEventListener('keydown', esc, true); } }, true);
  });
};

const PV_FMT = {
  bullet: 'toggleBulletList', ordered: 'toggleOrderedList', task: 'toggleTaskList',
  quote: 'toggleBlockquote', icode: 'toggleCode', code: 'toggleCodeBlock', hr: 'setHorizontalRule', link: pvLink, image: pvImage,
  bold: 'toggleBold', italic: 'toggleItalic', underline: 'toggleUnderline', strike: 'toggleStrike', sup: 'toggleSuperscript', sub: 'toggleSubscript',
};
document.querySelectorAll('[data-fmt]').forEach((b) => {
  b.addEventListener('mousedown', (e) => e.preventDefault()); // keep selection
  b.onclick = () => {
    if (!activeTab()) return;
    const cmd = PV_FMT[b.dataset.fmt];
    if (pvMode()) typeof cmd === 'function' ? cmd() : preview.editor.chain().focus()[cmd]().run();
    else { FORMATS[b.dataset.fmt](cmView); cmView.focus(); }
  };
});

// heading level dropdown
const hdSel = $('#hd-sel');
['¶', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'].forEach((l, i) => hdSel.add(new Option(l, i)));
function syncHeading() {
  let lvl = 0;
  if (pvMode()) { for (let l = 1; l <= 6; l++) if (preview.editor.isActive('heading', { level: l })) lvl = l; }
  else lvl = headingLevelAt(cmView.state);
  hdSel.value = lvl;
}
hdSel.onchange = () => {
  const lvl = +hdSel.value;
  if (!activeTab()) return syncHeading();
  if (pvMode()) {
    const c = preview.editor.chain().focus();
    (lvl ? c.setHeading({ level: lvl }) : c.setParagraph()).run();
  } else { setHeading(cmView, lvl); cmView.focus(); }
};
preview.editor.on('selectionUpdate', syncHeading);
preview.editor.on('update', syncHeading);
setImageBase(() => { const p = activeTab()?.path; return p ? p.replace(/[\\/][^\\/]*$/, '') : ''; });

window.addEventListener('keydown', (e) => {
  if (!e.ctrlKey) return;
  const k = e.key.toLowerCase();
  const tab = activeTab();
  if (k === 's') { e.preventDefault(); tab && saveTab(tab, e.shiftKey); }
  else if (k === 'k' && !e.shiftKey && !e.altKey) { e.preventDefault(); tab && document.querySelector('[data-fmt="link"]').click(); }
  else if (k === 'o') { e.preventDefault(); e.shiftKey ? openFolder() : $('#btn-open').click(); }
  else if (k === 'n') { e.preventDefault(); newTab(); }
  else if ((k === 'f' || k === 'h') && !e.shiftKey && !e.altKey) {
    e.preventDefault();
    openFind();
  }
  else if (k === 'w') { e.preventDefault(); tab && closeTab(tab.id); }
  else if (k === '\\') { e.preventDefault(); $('#btn-sidebar').click(); }
  else if (k === '1') { e.preventDefault(); setView('editor'); }
  else if (k === '2') { e.preventDefault(); setView('split'); }
  else if (k === '3') { e.preventDefault(); setView('preview'); }
  else if (k === 'tab' && state.tabs.length > 1) {
    e.preventDefault();
    const i = state.tabs.indexOf(tab);
    const n = state.tabs.length;
    switchTab(state.tabs[(i + (e.shiftKey ? n - 1 : 1)) % n].id);
  }
});

// drag & drop files
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  for (const f of e.dataTransfer.files) {
    const p = api.pathForFile(f);
    if (p) await openPath(p);
  }
});

// Tauri host: OS file drops arrive as real paths via this event
window.addEventListener('native-file-drop', async (e) => { for (const p of e.detail) await openPath(p); });

$('#btn-lang').onclick = () => {
  setLang(getLang() === 'zh' ? 'en' : 'zh');
  refreshTree(); renderOutline(); updateStatus(); renderTabs();
};

$('#btn-about').onclick = () => window.api.about('Hashmark', 'Markdown editor', t('btnOk'));

/* ---------- init ---------- */
applyStatic();
(async function init() {
  setView(state.view);
  renderTabs();
  const sess = LS.get('session', {});
  if (sess.folder) { state.folder = sess.folder; await refreshTree(); } else await refreshTree();
  const argv = await api.argvFiles();
  const files = [...(sess.files || []), ...argv];
  for (const p of files) await openPath(p);
  const act = state.tabs.find((t) => t.path === (argv.at(-1) || sess.active));
  if (act) switchTab(act.id);
  showPanel(state.tabs.some((t) => t.path && /\.(md|markdown)$/i.test(t.path)) ? 'outline' : 'files');
  if (!state.tabs.length) newTab();
})();

/* ---------- resizable splitter ---------- */
(() => {
  const panes = $('#panes'), ed = $('#pane-editor'), pv = $('#pane-preview'), sp = $('#splitter');
  const apply = (r) => { ed.style.flex = `0 0 ${r * 100}%`; pv.style.flex = '1'; };
  const saved = +LS.get('splitRatio', 0);
  if (saved > 0.1 && saved < 0.9) apply(saved);
  let ratio = saved;
  sp.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sp.setPointerCapture(e.pointerId);
    sp.classList.add('drag'); panes.classList.add('resizing');
    const move = (ev) => {
      const rect = panes.getBoundingClientRect();
      ratio = Math.min(0.85, Math.max(0.15, (ev.clientX - rect.left) / rect.width));
      apply(ratio);
    };
    const up = () => {
      sp.classList.remove('drag'); panes.classList.remove('resizing');
      sp.removeEventListener('pointermove', move);
      sp.removeEventListener('pointerup', up);
      if (ratio) LS.set('splitRatio', ratio);
    };
    sp.addEventListener('pointermove', move);
    sp.addEventListener('pointerup', up);
  });
  sp.addEventListener('dblclick', () => { ed.style.flex = ''; pv.style.flex = ''; ratio = 0; LS.set('splitRatio', 0); });
})();

/* ---------- resizable sidebar ---------- */
(() => {
  const side = $('#sidebar'), sp = $('#side-splitter');
  const saved = +LS.get('sideWidth', 0);
  if (saved >= 160) side.style.width = saved + 'px';
  sp.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sp.setPointerCapture(e.pointerId);
    sp.classList.add('drag'); document.body.classList.add('resizing');
    const left = side.getBoundingClientRect().left;
    const move = (ev) => { side.style.width = Math.min(window.innerWidth * 0.6, Math.max(160, ev.clientX - left)) + 'px'; };
    const up = () => {
      sp.classList.remove('drag'); document.body.classList.remove('resizing');
      sp.removeEventListener('pointermove', move); sp.removeEventListener('pointerup', up);
      LS.set('sideWidth', side.getBoundingClientRect().width);
    };
    sp.addEventListener('pointermove', move); sp.addEventListener('pointerup', up);
  });
  sp.addEventListener('dblclick', () => { side.style.width = ''; LS.set('sideWidth', 0); });
})();
