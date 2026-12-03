// Table toolbar icons: a 3x3 grid, with the affected row/column highlighted and a +/× marker at the top-right.
const C = 16 / 3, X0 = 2, Y0 = 6;
const frame = `<rect x="${X0}" y="${Y0}" width="16" height="16" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/>` +
  [1, 2].map((i) => `<path d="M${X0 + i * C} ${Y0}v16M${X0} ${Y0 + i * C}h16" stroke="currentColor" stroke-width="1" opacity=".55"/>`).join('');
const hlRow = (i) => `<rect x="${X0}" y="${Y0 + i * C}" width="16" height="${C}" fill="var(--accent)" opacity=".55"/>`;
const hlCol = (i) => `<rect x="${X0 + i * C}" y="${Y0}" width="${C}" height="16" fill="var(--accent)" opacity=".55"/>`;
const plus = '<path d="M20 1.5v5M17.5 4h5" stroke="var(--accent)" stroke-width="1.8" stroke-linecap="round"/>';
const minus = '<path d="M17.5 4h5" stroke="#e53935" stroke-width="1.8" stroke-linecap="round"/>';
const cross = '<path d="M17.8 1.8l4.4 4.4M22.2 1.8l-4.4 4.4" stroke="#e53935" stroke-width="1.8" stroke-linecap="round"/>';
const svg = (inner) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${inner}</svg>`;
const align = (a) => {
  const ln = [[3, 21], [3, 15], [3, 19]].map(([s, e], i) => {
    const w = e - s;
    const x1 = a === 'l' ? s : a === 'r' ? 24 - e : 12 - w / 2;
    return `<path d="M${x1} ${6 + i * 6}h${w}" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`;
  });
  return svg(ln.join(''));
};

export const ICONS = {
  insert: svg(frame + plus),
  addRowAbove: svg(hlRow(0) + frame + plus),
  addRowBelow: svg(hlRow(2) + frame + plus),
  addColLeft: svg(hlCol(0) + frame + plus),
  addColRight: svg(hlCol(2) + frame + plus),
  delRow: svg(hlRow(1) + frame + minus),
  delCol: svg(hlCol(1) + frame + minus),
  delTable: svg(frame + cross),
  alignLeft: align('l'),
  alignCenter: align('c'),
  alignRight: align('r'),
};

const vs = (inner) => '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>';
export const VIEW_ICONS = {
  editor: vs('<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14"/>'),
  split: vs('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/><rect x="3" y="4" width="9" height="16" rx="2" fill="currentColor" stroke="none" opacity=".45"/>'),
  preview: vs('<path d="M12 6.5C10 5 7 4.5 3 5v13c4-.5 7 0 9 1.5 2-1.5 5-2 9-1.5V5c-4-.5-7 0-9 1.5zM12 6.5v13"/>'),
};

// Top toolbar icons (same stroke style as the view switcher).
const FILE = '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>';
export const TOOL_ICONS = {
  sidebar: vs('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>'),
  new: vs(FILE + '<path d="M12 11v6M9 14h6"/>'),
  open: vs(FILE + '<path d="M12 18v-6M9 15l3-3 3 3"/>'),
  folder: vs('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
  save: vs('<path d="M5 3h11l3 3v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M7 3v5h8V3M7 21v-7h10v7"/>'),
  find: vs('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/>'),
};
