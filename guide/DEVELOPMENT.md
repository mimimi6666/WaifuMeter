# WaifuMeter WD21 原始碼

主程式在 work/wd21fw/firmware，基於 OpenDM40 0.4.1，保留上游授權。只有一個 Cortex-M4 更新檔，沒有依機型開關編譯。韌體程式使用原量測設定和校正記錄。語言碼放在設定第一個資料字的 bit 30 與 31，0 為繁中，1 為簡中，2 為英文，3 讀取時視為 0。設定檔長度與版本維持相容。

## 相容性

WD21 是首個公開版本。以下較早的 WD 編號只用來追溯開發與相容性測試。安裝與建置 WD21 都不需要取得舊韌體。

沿用 WD19 的 WDLANG.DAT 和字圖索引，WD19、WD20 和 WD21 共用同一份語言包。自 WD20 起使用 WDSKIN.DAT 第 0 頁既有的保留空間，在位移 438 至 441 寫入 00 4C 47 nn。nn 等於 01、02、03，分別請求繁中、簡中、英文。預設四個位元組全為零，代表不變。還原、未知值及無效資料不會改動語言。匯入時先驗證整份素材，再完成目錄提交，最後才套用語言。開機不再套用主題裡的語言碼，以保留之後的機身設定。WD19 會忽略這些保留欄位。頁尾 CRC 和檔案長度規則維持不變。

萬用表七鍵由 dragon::keys 繪製。動態圖示使用 tint(0xde3c)，一般文字使用 tint(TEXT)，選取時兩者使用 tint(INK)。每次只繪製最終顯示的標籤。切換到溫度或導通時，直接選擇對應字圖，並保留語言檔不可用時的舊版圖集。預覽只覆蓋文字區，符號沿用按鍵圖示配色。

## 編輯器快速開始

使用 Node.js 24，在專案根目錄執行下列指令。單純建置編輯器只用到 Node.js 內建模組。

```sh
node work/wd21-studio/build.cjs
python tools/package.py --check
```

網頁只部署 `docs/`。更新角色、色票和字圖時，留意角色原設計 [ZipZipPipe](https://www.pixiv.net/artworks/148186519) 的署名與非商用條件，並檢查範本 ZIP 內的 CREDITS.txt。

## 重建與檢查

- 在原始碼根目錄執行 `node work/wd21-studio/build.cjs`，會同時產生 `docs/index.html` 和 `outputs/WD21/WaifuMeter.html`。Claude 的兩份配色素材放在 `work/claude-skins/`。其餘角色、圖示和模擬畫面也都從 `work/` 讀取。
- 語言包已內附在 work/wd21fw/firmware/src/WDLANG.DAT。僅在需要改字圖時執行 `node work/wd19-pack.cjs`，同時更新 wd19_pack.rs。若更動語言包，請同步更新網頁的長度、CRC、索引和內嵌語言包，再重建編輯器。生成器使用 Windows 字型、Node.js 24 和 @napi-rs/canvas。不同字型檔可能改變輸出，必須讓韌體和語言包的校驗碼一致。畫面字圖來源是兩份 wd19-zh-*.json。每個中文字庫有 511 個鍵，每鍵兩種尺寸。兩個索引都採用相對位址，兩份字庫的起始位址相隔 106 個 4 KiB 區塊。固定標籤緊接在後，共三組，每組 48 槽，每槽 256 位元組，45 槽有使用。英文一般文字由原字型繪製。
- 韌體建置使用 PowerShell 7、Windows GNU 版 Rust / Cargo 1.99.0，含 rust-src、LLVM tools、thumbv7em-none-eabihf 目標及對應 Cargo 離線快取。工具鏈放在 work/rust-local，快取在 work/arm-cargo。將環境變數 WAIFUMETER_PYTHON 指向 Python 3 執行檔。也可把 WAIFUMETER_TOOLROOT 指向外部工具目錄，它需包含 rust-local、arm-cargo 與 arm-rustup。工作目錄需可寫。工具鏈、作業系統字型與套件不在本包內。
- 先執行 `./work/wd21-build.ps1`，確認沒有錯誤，再執行 `./work/wd21-finalize.ps1`，輸出在 work/arm-check-wd21/DM40WD21.BIN。編譯選項和編譯器版本會影響尺寸，不能跳過 link-native.x 空間門檻、arm-check.py 堆疊檢查、封裝往返比對及 pa5-elf.py 檢查。
- 完成編譯後，可用 `python -B work/wd21-model-test.py` 執行 18 組 ARM 模擬。使用 Unicorn 2.1.4、Capstone 5.0.7 和合成校正記錄。測試啟動至 USB 初始化入口，並呼叫實際設定觸控、重繪與儲存處理程式。未測試實體 USB 收發及量測電路。
- 在 PowerShell 設定 `$env:WD21_TEST_EXPORT=(Resolve-Path work/wd21-editor-shots/English.dat).Path` 後，執行 `python -B work/wd21-model-test.py lg` 檢查 10 組語言匯入與 3 次開機。沿用該環境變數再執行 `python -B work/wd21-model-test.py keys`，以 ARM 指令驗證 69 組按鍵繪圖結果。可用 `node work/wd21-meter-test.cjs` 測試網頁匯出和按鍵顏色，需安裝 Playwright 與 Chrome。
- `node work/wd21-upload.cjs` 測試記憶體中的虛擬磁碟。用 `node work/wd21-ui.cjs` 與 `node work/wd21-ui.cjs work/wd15-probe.DAT` 檢查兩個主題的 UI，共 408 組七鍵狀態。若要另測 WD20 與 WD21 的雙向更新，可將 WD20 原始碼目錄 work/wd20fw 及其建置結果 work/arm-check-wd20/DM40WD20.BIN 放到相同層級，再執行 `node work/wd21-compat.cjs`。畫面檢查另需 @napi-rs/canvas。模擬檔 WDRAGON.DAT、lower.dat、WDZH.DAT 及其他舊版素材只用於建置和回歸測試。安裝請取用 WD21 更新包的檔案。
- 在倉庫根目錄以 Node.js 24 建置前端。執行 `npm install --no-save --package-lock=false playwright` 及 `npx playwright install chromium` 後，可跑 `node tools/pages-test.cjs`。測試會暫時啟動本機 HTTP 伺服器，檢查 GitHub Pages 專案路徑、下載與署名。也可設定 CHROME_PATH 指向已安裝的 Chrome。
- 韌體完成建置後，可用 `python -B work/wd21-first-install.py` 重現 12 組首次開機。測試不接觸實機。首裝 ZIP 可用 `python tools/package.py` 重新生成，或用 `python tools/package.py --check` 核對。
- 若需發佈或再散布，請另外確認插畫、字型與個別素材的授權。上游程式碼的 MIT 授權不代替這些授權。
