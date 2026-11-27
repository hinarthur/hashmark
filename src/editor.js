import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection } from '@codemirror/view';
import { EditorState, Annotation, EditorSelection } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { syntaxHighlighting, HighlightStyle, indentOnInput } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';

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
      keymap.of([...formatKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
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
