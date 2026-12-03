import { Editor, Node } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import Superscript from '@tiptap/extension-superscript';
import Subscript from '@tiptap/extension-subscript';
import { Markdown } from 'tiptap-markdown';

// Always serialize tables as GFM. The stock serializer falls back to "[table]"
// when a cell has several paragraphs (e.g. after pressing Enter in a cell),
// which wipes the whole table from the markdown source.
const SafeTable = Table.extend({
  addStorage() {
    return {
      markdown: {
        serialize(state, node) {
          state.inTable = true;
          let cols = 0;
          node.forEach((row, _p, i) => {
            cols = Math.max(cols, row.childCount);
            state.write('| ');
            row.forEach((cell, _q, j) => {
              if (j) state.write(' | ');
              const parts = [];
              cell.forEach((block) => {
                if (block.textContent.trim()) parts.push(block);
              });
              parts.forEach((block, k) => {
                if (k) state.write(' ');
                state.renderInline(block);
              });
            });
            for (let j = row.childCount; j < cols; j++) state.write(' | ');
            state.write(' |');
            state.ensureNewLine();
            if (!i) {
              state.write(`| ${Array.from({ length: cols }, () => '---').join(' | ')} |`);
              state.ensureNewLine();
            }
          });
          state.closeBlock(node);
          state.inTable = false;
        },
        parse: {},
      },
    };
  },
});

// Inline image. The markdown keeps the (relative) src; only the displayed <img>
// is resolved against the current document's folder.
let imageBase = () => '';
export const setImageBase = (fn) => { imageBase = fn; };
const displaySrc = (src) => {
  const dir = imageBase();
  if (!src || !dir || /^(?:[a-z][a-z0-9+.-]+:|\/\/)/i.test(src)) return src;
  try { return new URL(src, 'file:///' + dir.replace(/\\/g, '/').replace(/^\/+/, '') + '/').href; } catch { return src; }
};
const Img = Node.create({
  name: 'image',
  inline: true,
  group: 'inline',
  draggable: true,
  addAttributes() { return { src: { default: null }, alt: { default: null }, title: { default: null } }; },
  parseHTML() { return [{ tag: 'img[src]' }]; },
  renderHTML({ node }) {
    const { src, alt, title } = node.attrs;
    return ['img', { src: displaySrc(src), alt, title }];
  },
  addStorage() {
    return {
      markdown: {
        serialize(state, node) {
          const url = (node.attrs.src || '').replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');
          const title = node.attrs.title ? ` "${node.attrs.title.replace(/"/g, '\\"')}"` : '';
          state.write(`![${state.esc(node.attrs.alt || '')}](${url}${title})`);
        },
        parse: {},
      },
    };
  },
});

// Rendered, editable view. Markdown source is never shown here.
export function createPreview(host, onChange) {
  let suppress = false;
  const editor = new Editor({
    element: host,
    extensions: [
      StarterKit.configure({ link: { openOnClick: false } }),
      SafeTable.configure({ resizable: false }),
      TableRow, TableHeader, TableCell,
      Superscript, Subscript, Img,
      TaskList, TaskItem.configure({ nested: true }),
      Markdown.configure({ html: true, tightLists: true, bulletListMarker: '-', linkify: true, breaks: false }),
    ],
    content: '',
    onUpdate: () => { if (!suppress) onChange(getMarkdown()); },
  });
  const getMarkdown = () => editor.storage.markdown.getMarkdown();
  return {
    editor,
    getMarkdown,
    setMarkdown(text) {
      suppress = true;
      try { editor.commands.setContent(text); } finally { suppress = false; }
    },
    scrollToHeading(index) {
      const hs = editor.view.dom.querySelectorAll('h1,h2,h3,h4,h5,h6');
      const h = hs[index];
      if (h) h.scrollIntoView({ block: 'start', behavior: 'smooth' });
    },
  };
}
