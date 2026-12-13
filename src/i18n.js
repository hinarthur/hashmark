const dict = {
  en: {
    sidebar: 'Toggle sidebar (Ctrl+\\)', new: 'New', newT: 'New (Ctrl+N)', open: 'Open File', openT: 'Open file (Ctrl+O)',
    folder: 'Open Folder', folderT: 'Open folder (Ctrl+Shift+O)', save: 'Save', saveT: 'Save (Ctrl+S)', auto: 'Auto', autoT: 'Autosave files that already have a path',
    theme: 'Toggle light / dark', lang: 'Switch language', about: 'About / version', btnOk: 'OK',table: 'Table', rows: 'Rows', cols: 'Columns',
    insert: 'Insert table', addRowAbove: 'Insert row above', addRowBelow: 'Insert row below', addColLeft: 'Insert column left', addColRight: 'Insert column right',
    delRow: 'Delete row', delCol: 'Delete column', delTable: 'Delete table', alignLeft: 'Align left', alignCenter: 'Align center', alignRight: 'Align right',
    vEditor: 'Editor (Ctrl+1)', vSplit: 'Split (Ctrl+2)', vPreview: 'Preview (Ctrl+3)',
    files: 'Files', outline: 'Outline', noFolder: 'No folder opened<br>Click "Open Folder"', noHeadings: 'No headings',
    addFile: 'New file', addDir: 'New folder', namePh: 'Name, Enter to confirm', createFail: 'Cannot create (invalid name or already exists)', rename: 'Rename', renameFail: 'Cannot rename (invalid name or already exists)',
    recent: 'Recent folders', recentT: 'Recent folders', noRecent: 'No recent folders', clearRecent: 'Clear recent list',
    emptyHeading: '(empty)', untitled: 'Untitled-', cantOpen: 'Cannot open: ', fileMissing: 'File not found (moved or deleted): ',
    confirm: (n) => `"${n}" has unsaved changes. Save?`, btnSave: 'Save', btnDiscard: "Don't Save", btnCancel: 'Cancel',
    pos: (l, c, n) => `Ln ${l}, Col ${c}  |  ${n} lines`,
    conflict: (n) => `"${n}" was modified by another program or computer, and you have unsaved changes.`,
    btnReload: 'Reload (discard mine)', btnKeep: 'Keep mine',
    conflictSave: (n) => `"${n}" was modified outside Hashmark since you opened it. Overwrite it with your version?`,
    btnOverwrite: 'Overwrite', btnReloadDisk: 'Reload from disk',
    lineH: 'Line spacing', zoomIn: 'Zoom in (Ctrl +)', zoomOut: 'Zoom out (Ctrl -)', zoomReset: 'Reset zoom (Ctrl 0)',
    headingT: 'Heading level', quoteT: 'Quote', icodeT: 'Inline code (Ctrl+E)', codeT: 'Code block', hrT: 'Horizontal rule', linkT: 'Link (Ctrl+K)', emojiT: 'Emoji', symbolT: 'Symbols', emojiSearch: 'Search (English name)…', imageT: 'Image (paste or drop images into the editor)',
    linkUrl: 'Link URL (leave empty to remove)', imageUrl: 'Image URL', imgNeedSave: 'Save the file first, so the image can be stored in an "assets" folder next to it.',
    stats: (w, c, m) => `${w} words · ${c} chars · ~${m} min`, statsSel: (w, c) => `Selected: ${w} words · ${c} chars`,
    bulletT: 'Bullet list (Ctrl+Shift+8)', orderedT: 'Numbered list (Ctrl+Shift+7)', taskT: 'Task list (Ctrl+Shift+9)', supT: 'Superscript', subT: 'Subscript',
    boldT: 'Bold (Ctrl+B)', italicT: 'Italic (Ctrl+I)', underlineT: 'Underline (Ctrl+U)', strikeT: 'Strikethrough (Ctrl+Shift+X)',
    findT: 'Find & Replace (Ctrl+F)', find: 'Find', replaceWith: 'Replace with', replace: 'Replace', replaceAll: 'Replace all', findPrev: 'Previous (Shift+Enter)', findNext: 'Next (Enter)',
    matchCase: 'Match case', wholeWord: 'Whole word', regex: 'Regular expression', close: 'Close',
  },
  zh: {
    sidebar: '切換側邊欄 (Ctrl+\\)', new: '新增', newT: '新增 (Ctrl+N)', open: '開啟檔案', openT: '開啟檔案 (Ctrl+O)',
    folder: '開啟資料夾', folderT: '開啟資料夾 (Ctrl+Shift+O)', save: '儲存', saveT: '儲存 (Ctrl+S)', auto: '自動', autoT: '自動儲存（僅限已有檔案路徑者）',
    theme: '切換 Light / Dark', lang: '切換語言', about: '關於 / 版本', btnOk: '確定',table: '表格', rows: '列數', cols: '欄數',
    insert: '插入表格', addRowAbove: '在上方插入列', addRowBelow: '在下方插入列', addColLeft: '在左側插入欄', addColRight: '在右側插入欄',
    delRow: '刪除列', delCol: '刪除欄', delTable: '刪除表格', alignLeft: '靠左', alignCenter: '置中', alignRight: '靠右',
    vEditor: '編輯器 (Ctrl+1)', vSplit: '分割 (Ctrl+2)', vPreview: '預覽 (Ctrl+3)',
    files: '檔案', outline: '大綱', noFolder: '尚未開啟資料夾<br>按「開啟資料夾」', noHeadings: '沒有標題',
    addFile: '新增檔案', addDir: '新增資料夾', namePh: '輸入名稱，Enter 確認', createFail: '無法建立（名稱無效或已存在）', rename: '重新命名', renameFail: '無法重新命名（名稱無效或已存在）',
    recent: '最近開啟的資料夾', recentT: '最近開啟的資料夾', noRecent: '沒有最近開啟的資料夾', clearRecent: '清除最近紀錄',
    emptyHeading: '(空白)', untitled: '未命名-', cantOpen: '無法開啟：', fileMissing: '找不到檔案（可能已被移動或刪除）：',
    confirm: (n) => `「${n}」尚未儲存，是否儲存？`, btnSave: '儲存', btnDiscard: '不儲存', btnCancel: '取消',
    pos: (l, c, n) => `行 ${l}，列 ${c}　共 ${n} 行`,
    conflict: (n) => `「${n}」已被其他程式或電腦修改，而你也有尚未儲存的變更。`,
    btnReload: '重新載入（捨棄我的）', btnKeep: '保留我的',
    conflictSave: (n) => `「${n}」在你開啟後已被外部修改，要用你的版本覆蓋嗎？`,
    btnOverwrite: '覆蓋', btnReloadDisk: '重新載入磁碟版本',
    lineH: '行距', zoomIn: '放大 (Ctrl +)', zoomOut: '縮小 (Ctrl -)', zoomReset: '重設縮放 (Ctrl 0)',
    headingT: '標題層級', quoteT: '引用', icodeT: '行內程式碼 (Ctrl+E)', codeT: '程式碼區塊', hrT: '水平線', linkT: '連結 (Ctrl+K)', emojiT: '表情符號', symbolT: '符號', emojiSearch: '搜尋（英文名稱）…', imageT: '圖片（可直接貼上或拖入圖片）',
    linkUrl: '連結網址（留空則移除連結）', imageUrl: '圖片網址', imgNeedSave: '請先儲存檔案，圖片才能存到檔案旁的 assets 資料夾。',
    stats: (w, c, m) => `${c} 字 · 約 ${m} 分鐘`, statsSel: (w, c) => `已選取：${c} 字`,
    bulletT: '項目符號清單 (Ctrl+Shift+8)', orderedT: '編號清單 (Ctrl+Shift+7)', taskT: '待辦清單 (Ctrl+Shift+9)', supT: '上標', subT: '下標',
    boldT: '粗體 (Ctrl+B)', italicT: '斜體 (Ctrl+I)', underlineT: '底線 (Ctrl+U)', strikeT: '刪除線 (Ctrl+Shift+X)',
    findT: '尋找與取代 (Ctrl+F)', find: '尋找', replaceWith: '取代為', replace: '取代', replaceAll: '全部取代', findPrev: '上一個 (Shift+Enter)', findNext: '下一個 (Enter)',
    matchCase: '區分大小寫', wholeWord: '全字比對', regex: '正規表示式', close: '關閉',
  },
};

let lang = 'en';
lang = window.api?.getSetting('lang') || 'en';
if (!dict[lang]) lang = 'en';

export const getLang = () => lang;
export const t = (k, ...a) => { const v = dict[lang][k]; return typeof v === 'function' ? v(...a) : v; };
export function setLang(l) {
  lang = l;
  window.api?.setSetting('lang', l);
  document.documentElement.lang = l === 'zh' ? 'zh-Hant' : 'en';
  applyStatic();
}
export function applyStatic() {
  document.querySelectorAll('[data-i18n]').forEach((e) => (e.innerHTML = t(e.dataset.i18n)));
  document.querySelectorAll('[data-i18n-title]').forEach((e) => (e.title = t(e.dataset.i18nTitle)));
}
