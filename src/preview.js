import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import { Markdown } from 'tiptap-markdown';

// Rendered, editable view. Markdown source is never shown here.
export function createPreview(host, onChange) {
  let suppress = false;
  const editor = new Editor({
    element: host,
    extensions: [
      StarterKit.configure({ link: { openOnClick: false } }),
      Table.configure({ resizable: false }),
      TableRow, TableHeader, TableCell,
      TaskList, TaskItem.configure({ nested: true }),
      Markdown.configure({ html: false, tightLists: true, bulletListMarker: '-', linkify: true, breaks: false }),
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
