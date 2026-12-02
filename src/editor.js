import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection } from '@codemirror/view';
import { EditorState, Annotation, EditorSelection } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { syntaxHighlighting, HighlightStyle, indentOnInput } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { search, searchKeymap, SearchQuery, setSearchQuery, getSearchQuery, findNext, findPrevious, replaceNext, replaceAll, closeSearchPanel } from '@codemirror/search';
import { t as tr } from './i18n.js';

// Custom (localised) find & replace panel.
function createSearchPanel(view) {
  const dom = document.createElement('div');
  dom.className = 'find-panel';
  const q = getSearchQuery(view.state);
  const mk = (tag, props) => Object.assign(document.createElement(tag), props);
  const findIn = mk('input', { placeholder: tr('find'), value: q.search, spellcheck: false });
  const repIn = mk('input', { placeholder: tr('replaceWith'), value: q.replace, spellcheck: false });
  const opts = { caseSensitive: q.caseSensitive, regexp: q.regexp, wholeWord: q.wholeWord };
  const toggles = [['caseSensitive', 'Aa', 'matchCase'], ['wholeWord', 'ab', 'wholeWord'], ['regexp', '.*', 'regex']].map(([k, label, tip]) => {
    const b = mk('button', { textContent: label, title: tr(tip), className: 'tgl' + (opts[k] ? ' active' : '') });
    b.onclick = () => { opts[k] = !opts[k]; b.classList.toggle('active', opts[k]); commit(); findIn.focus(); };
    return b;
  });
  const btn = (text, title, fn) => mk('button', { textContent: text, title, onclick: () => { commit(); fn(view); } });
  const count = mk('span', { className: 'find-count' });
  function commit() {
    const query = new SearchQuery({ search: findIn.value, replace: repIn.value, ...opts });
    if (!query.eq(getSearchQuery(view.state))) view.dispatch({ effects: setSearchQuery.of(query) });
    updateCount(query);
  }
  function updateCount(query = getSearchQuery(view.state)) {
    findIn.classList.toggle('bad', !!findIn.value && !query.valid);
    if (!findIn.value || !query.valid) { count.textContent = ''; return; }
    let n = 0;
    const cur = query.getCursor(view.state);
    for (let r = cur.next(); !r.done && n < 10000; r = cur.next()) n++;
    count.textContent = n >= 10000 ? '10000+' : String(n);
  }
  const key = (fn) => (e) => {
    if (e.key === 'Enter') { e.preventDefault(); commit(); (e.shiftKey ? findPrevious : fn)(view); }
    else if (e.key === 'Escape') { e.preventDefault(); closeSearchPanel(view); view.focus(); }
  };
  findIn.onkeydown = key(findNext);
  repIn.onkeydown = key(replaceNext);
  findIn.oninput = repIn.oninput = commit;
  const row1 = mk('div', { className: 'find-row' });
  row1.append(findIn, ...toggles, btn('↑', tr('findPrev'), findPrevious), btn('↓', tr('findNext'), findNext), count);
  const row2 = mk('div', { className: 'find-row' });
  row2.append(repIn, btn(tr('replace'), tr('replace'), replaceNext), btn(tr('replaceAll'), tr('replaceAll'), replaceAll),
    mk('button', { textContent: '✕', title: tr('close'), onclick: () => { closeSearchPanel(view); view.focus(); } }));
  dom.append(row1, row2);
  return {
    dom,
    top: true,
    mount() { findIn.focus(); findIn.select(); updateCount(); },
    update(u) {
      const query = getSearchQuery(u.state);
      if (query.search !== findIn.value && document.activeElement !== findIn) findIn.value = query.search;
      if (u.docChanged || u.transactions.some((tr) => tr.effects.some((e) => e.is(setSearchQuery)))) updateCount(query);
    },
  };
}

// Toggle an inline wrapper (e.g. ** for bold) around the selection.
function toggleWrap(open, close = open) {
  return (view) => {
    const { state } = view;
    view.dispatch(state.changeByRange((r) => {
      const doc = state.doc;
      const before = doc.sliceString(Math.max(0, r.from - open.length), r.from);
      const after = doc.sliceString(r.to, Math.min(doc.length, r.to + close.length));
      if (before === open && after === close) {
        return {
          changes: [{ from: r.from - open.length, to: r.from }, { from: r.to, to: r.to + close.length }],
          range: EditorSelection.range(r.from - open.length, r.to - open.length),
        };
      }
      const sel = doc.sliceString(r.from, r.to);
      if (sel.length >= open.length + close.length && sel.startsWith(open) && sel.endsWith(close)) {
        return {
          changes: { from: r.from, to: r.to, insert: sel.slice(open.length, sel.length - close.length) },
          range: EditorSelection.range(r.from, r.to - open.length - close.length),
        };
      }
      return {
        changes: [{ from: r.from, insert: open }, { from: r.to, insert: close }],
        range: EditorSelection.range(r.from + open.length, r.to + open.length),
      };
    }));
    return true;
  };
}
export const FORMATS = {
  bold: toggleWrap('**'),
  italic: toggleWrap('*'),
  underline: toggleWrap('<u>', '</u>'),
  strike: toggleWrap('~~'),
  sup: toggleWrap('<sup>', '</sup>'),
  sub: toggleWrap('<sub>', '</sub>'),
};
const formatKeymap = [
  { key: 'Mod-b', run: toggleWrap('**') },
  { key: 'Mod-i', run: toggleWrap('*') },
  { key: 'Mod-u', run: toggleWrap('<u>', '</u>') },
  { key: 'Mod-Shift-x', run: toggleWrap('~~') },
  { key: 'Mod-e', run: toggleWrap('`') },
];

export const External = Annotation.define();

// Heading size / colour are applied live as you type `#`, `##`, ...
const style = HighlightStyle.define([
  { tag: t.heading1, fontSize: '2em', fontWeight: '700', color: 'var(--h1)' },
  { tag: t.heading2, fontSize: '1.7em', fontWeight: '700', color: 'var(--h2)' },
  { tag: t.heading3, fontSize: '1.45em', fontWeight: '700', color: 'var(--h3)' },
  { tag: t.heading4, fontSize: '1.25em', fontWeight: '700', color: 'var(--h4)' },
  { tag: t.heading5, fontSize: '1.1em', fontWeight: '700', color: 'var(--h5)' },
  { tag: t.heading6, fontSize: '1em', fontWeight: '700', color: 'var(--h6)' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.link, color: 'var(--link)' },
  { tag: t.url, color: 'var(--link)', textDecoration: 'underline' },
  { tag: t.monospace, color: 'var(--h2)', background: 'var(--code-bg)' },
  { tag: t.quote, color: 'var(--quote)' },
  { tag: [t.processingInstruction, t.contentSeparator], color: 'var(--muted)' },
  { tag: t.keyword, color: 'var(--h5)' },
  { tag: [t.string, t.regexp], color: 'var(--h3)' },
  { tag: [t.number, t.bool, t.atom], color: 'var(--h2)' },
  { tag: t.comment, color: 'var(--muted)', fontStyle: 'italic' },
  { tag: [t.function(t.variableName), t.propertyName], color: 'var(--h4)' },
  { tag: t.typeName, color: 'var(--h4)' },
]);

export function createState(doc, extra = []) {
  return EditorState.create({
    doc,
    extensions: [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightActiveLine(),
      drawSelection(),
      history(),
      indentOnInput(),
      EditorView.lineWrapping,
      markdown({ base: markdownLanguage, codeLanguages: languages }),
      syntaxHighlighting(style),
      search({ top: true, createPanel: createSearchPanel }),
      keymap.of([...formatKeymap, ...searchKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
      ...extra,
    ],
  });
}

// Replace only the differing middle part so cursor/scroll are preserved.
export function applyExternalText(view, text) {
  const cur = view.state.doc.toString();
  if (cur === text) return;
  let a = 0;
  const max = Math.min(cur.length, text.length);
  while (a < max && cur[a] === text[a]) a++;
  let b = 0;
  while (b < max - a && cur[cur.length - 1 - b] === text[text.length - 1 - b]) b++;
  view.dispatch({
    changes: { from: a, to: cur.length - b, insert: text.slice(a, text.length - b) },
    annotations: External.of(true),
  });
}
