// Markdown pipe-table helpers operating on a CodeMirror EditorView.
const SEP = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;

function splitCells(text) {
  let s = text.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') { cur += '\\|'; i++; }
    else if (s[i] === '|') { cells.push(cur.trim()); cur = ''; }
    else cur += s[i];
  }
  cells.push(cur.trim());
  return cells;
}

export function findTable(view) {
  const doc = view.state.doc;
  const pos = view.state.selection.main.head;
  const isRow = (n) => n >= 1 && n <= doc.lines && doc.line(n).text.includes('|') && doc.line(n).text.trim() !== '';
  const cur = doc.lineAt(pos).number;
  if (!isRow(cur)) return null;
  let from = cur, to = cur;
  while (isRow(from - 1)) from--;
  while (isRow(to + 1)) to++;
  if (to - from < 1 || !SEP.test(doc.line(from + 1).text)) return null;
  const lines = [];
  for (let n = from; n <= to; n++) lines.push(doc.line(n).text);
  const header = splitCells(lines[0]);
  const aligns = splitCells(lines[1]).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'c' : c.endsWith(':') ? 'r' : c.startsWith(':') ? 'l' : ''));
  const rows = lines.slice(2).map(splitCells);
  const rowIdx = cur - from; // 0 header, 1 sep, 2+ body
  const ln = doc.line(cur);
  const before = ln.text.slice(0, pos - ln.from);
  let pipes = (before.match(/(?<!\\)\|/g) || []).length;
  if (ln.text.trim().startsWith('|')) pipes--;
  const n = header.length;
  const col = Math.max(0, Math.min(n - 1, pipes));
  return { startLine: from, endLine: to, header, aligns, rows, rowIdx, col };
}

function render(tb) {
  const n = Math.max(tb.header.length, ...tb.rows.map((r) => r.length));
  const fix = (r) => Array.from({ length: n }, (_, i) => r[i] ?? '');
  const all = [fix(tb.header), ...tb.rows.map(fix)];
  const aligns = Array.from({ length: n }, (_, i) => tb.aligns[i] || '');
  const w = Array.from({ length: n }, (_, i) => Math.max(3, ...all.map((r) => strWidth(r[i]))));
  const pad = (s, i) => s + ' '.repeat(w[i] - strWidth(s));
  const line = (r) => '| ' + r.map(pad).join(' | ') + ' |';
  const sep = '| ' + aligns.map((a, i) => {
    const d = '-'.repeat(w[i]);
    return a === 'c' ? ':' + d.slice(2) + ':' : a === 'r' ? d.slice(1) + ':' : a === 'l' ? ':' + d.slice(1) : d;
  }).join(' | ') + ' |';
  return [line(all[0]), sep, ...all.slice(1).map(line)].join('\n');
}

// CJK characters take two columns
function strWidth(s) {
  let w = 0;
  for (const ch of s) w += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹯＀-｠￠-￦]/.test(ch) ? 2 : 1;
  return w;
}

function replaceTable(view, tb, text) {
  const doc = view.state.doc;
  const from = doc.line(tb.startLine).from;
  const to = doc.line(tb.endLine).to;
  view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from } });
  view.focus();
}

export function insertTable(view, rows, cols) {
  const header = Array.from({ length: cols }, (_, i) => `Header ${i + 1}`);
  const body = Array.from({ length: Math.max(0, rows - 1) }, () => Array(cols).fill(''));
  const text = render({ header, aligns: [], rows: body });
  const { head } = view.state.selection.main;
  const ln = view.state.doc.lineAt(head);
  const lead = ln.text.trim() === '' ? '' : '\n\n';
  const ins = lead + text + '\n';
  view.dispatch({ changes: { from: ln.text.trim() === '' ? ln.from : ln.to, to: ln.text.trim() === '' ? ln.from : ln.to, insert: ins }, selection: { anchor: (ln.text.trim() === '' ? ln.from : ln.to) + lead.length + 2 } });
  view.focus();
}

export function tableOp(view, op) {
  const tb = findTable(view);
  if (!tb) return false;
  const n = tb.header.length;
  const bodyIdx = tb.rowIdx - 2;
  switch (op) {
    case 'addRowAbove': tb.rows.splice(Math.max(0, bodyIdx), 0, Array(n).fill('')); break;
    case 'addRowBelow': tb.rows.splice(bodyIdx < 0 ? 0 : bodyIdx + 1, 0, Array(n).fill('')); break;
    case 'delRow': if (bodyIdx >= 0) tb.rows.splice(bodyIdx, 1); break;
    case 'addColLeft':
    case 'addColRight': {
      const at = op === 'addColLeft' ? tb.col : tb.col + 1;
      tb.header.splice(at, 0, 'Header');
      tb.aligns.splice(at, 0, '');
      tb.rows.forEach((r) => { while (r.length < n) r.push(''); r.splice(at, 0, ''); });
      break;
    }
    case 'delCol':
      if (n <= 1) return true;
      tb.header.splice(tb.col, 1);
      tb.aligns.splice(tb.col, 1);
      tb.rows.forEach((r) => r.splice(tb.col, 1));
      break;
    case 'alignLeft': tb.aligns[tb.col] = 'l'; break;
    case 'alignCenter': tb.aligns[tb.col] = 'c'; break;
    case 'alignRight': tb.aligns[tb.col] = 'r'; break;
    case 'delTable': {
      const doc = view.state.doc;
      const from = doc.line(tb.startLine).from;
      const to = Math.min(doc.length, doc.line(tb.endLine).to + 1);
      view.dispatch({ changes: { from, to, insert: '' } });
      view.focus();
      return true;
    }
  }
  replaceTable(view, tb, render(tb));
  return true;
}
