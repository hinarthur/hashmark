# Hashmark

輕量的 Markdown 編輯器，以 Electron 打包成 Windows 可攜式程式（免安裝）。

## 功能

- 三種檢視模式：編輯器、分割、預覽（`Ctrl+1` / `Ctrl+2` / `Ctrl+3`）
- 原始碼編輯使用 CodeMirror 6，預覽使用 TipTap
- 多分頁編輯，關閉未儲存的檔案時會提示
- 側邊欄：資料夾檔案樹與文件大綱
- 表格工具列：插入表格、增刪列／欄、設定欄位對齊
- 支援工作清單（task list）與連結
- 淺色／深色主題切換
- 介面支援繁體中文與英文

## 快捷鍵

| 快捷鍵 | 功能 |
| --- | --- |
| `Ctrl+N` | 新增 |
| `Ctrl+O` | 開啟檔案 |
| `Ctrl+Shift+O` | 開啟資料夾 |
| `Ctrl+S` | 儲存 |
| `Ctrl+B` | 切換側邊欄 |
| `Ctrl+1` / `2` / `3` | 編輯器／分割／預覽 |

## 下載

到 [Releases](https://github.com/hinarthur/hashmark/releases) 下載 `Hashmark-<版本>.exe`，雙擊即可執行。

## 開發

需要 [Node.js](https://nodejs.org/)。

```bash
npm install
npm run dev     # 建置並啟動 Electron
```

| 指令 | 說明 |
| --- | --- |
| `npm run dev` | 以 development 模式建置後啟動 Electron |
| `npm run build` | 只用 Vite 建置前端到 `dist/` |
| `npm start` | 直接啟動 Electron（需先建置） |
| `npm run dist` | 建置並打包成 Windows 可攜式 exe，輸出到 `release/` |

## 專案結構

```
electron/   Electron 主程序與 preload
src/        前端程式（編輯器、預覽、表格、多語系、樣式）
build/      應用程式圖示
scripts/    圖示產生腳本
```

## 技術

Electron、Vite、CodeMirror 6、TipTap、electron-builder
