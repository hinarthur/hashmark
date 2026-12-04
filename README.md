# Hashmark

輕量的 Markdown 編輯器，以 Electron 打包成 Windows 可攜式程式（免安裝）。另提供體積小很多的 Tauri 版（約 4 MB）。

## 功能

- 三種檢視模式：編輯器、分割、預覽（`Ctrl+1` / `Ctrl+2` / `Ctrl+3`）
- 原始碼編輯使用 CodeMirror 6，預覽使用 TipTap
- 多分頁編輯，關閉未儲存的檔案時會提示
- 側邊欄：資料夾檔案樹與文件大綱
- 表格工具列：插入表格、增刪列／欄、設定欄位對齊
- 支援工作清單（task list）與連結
- 基本文字格式：粗體、斜體、底線、刪除線、行內程式碼（編輯器與預覽皆可用快捷鍵）
- 自動儲存：停止輸入 1 秒後自動寫入已有路徑的檔案，視窗失去焦點時也會存檔（工具列「自動」可開關）
- 可拖曳調整寬度的分隔欄：編輯器／預覽之間、側邊欄與編輯區之間（寬度會記住，雙擊分隔欄可還原預設）
- 表格儲存為標準 GFM；儲存格內按 Enter 不會再讓表格消失（同一儲存格的多段文字會以空白串接）
- 啟動時自動檢查 GitHub Releases，有新版會提示前往下載（可選擇略過該版本）
- 淺色／深色主題切換
- 介面支援繁體中文與英文

## 快捷鍵

| 快捷鍵 | 功能 |
| --- | --- |
| `Ctrl+N` | 新增 |
| `Ctrl+O` | 開啟檔案 |
| `Ctrl+Shift+O` | 開啟資料夾 |
| `Ctrl+S` | 儲存 |
| `Ctrl+\` | 切換側邊欄 |
| `Ctrl+B` | 粗體 |
| `Ctrl+I` | 斜體 |
| `Ctrl+U` | 底線（Markdown 以 `<u>…</u>` 儲存） |
| `Ctrl+Shift+X` | 刪除線（僅編輯器） |
| `Ctrl+E` | 行內程式碼（僅編輯器） |
| `Ctrl+1` / `2` / `3` | 編輯器／分割／預覽 |

## 下載

到 [Releases](https://github.com/hinarthur/hashmark/releases) 下載 `Hashmark.exe`，雙擊即可執行。

## 發佈新版

1. 調高 `package.json` 的 `version`（例如 `1.2.0`）
2. `npm run dist` 打包出 `release/Hashmark.exe`
3. 在 GitHub 建立 tag 為 `v1.2.0` 的 Release 並上傳 exe，例如：
   `gh release create v1.2.0 release/Hashmark.exe --title "Hashmark v1.2.0" --notes "..."`

已安裝含更新檢查的版本（1.1.1 起）下次啟動時就會收到提示。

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
| `npm run tauri:dev` | 建置前端後以 Tauri 啟動（需要 [Rust](https://rustup.rs/) 與 MSVC 建置工具） |
| `npm run tauri:build` | 打包 Tauri 版單檔 exe，輸出到 `src-tauri/target/release/hashmark.exe` |

Tauri 版使用系統的 WebView2（Windows 11 內建），不需要使用者安裝 Rust。

## 專案結構

```
electron/   Electron 主程序與 preload
src-tauri/  Tauri 版外殼（Rust 後端，shim.js 提供與 preload 相同的 window.api）
src/        前端程式（編輯器、預覽、表格、多語系、樣式）
build/      應用程式圖示
scripts/    圖示產生腳本
```

## 技術

Electron / Tauri、Vite、CodeMirror 6、TipTap、electron-builder

作者：[hinarthur](https://github.com/hinarthur)
