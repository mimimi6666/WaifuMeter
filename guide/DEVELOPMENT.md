# WaifuMeter WD24 原始碼 · DM40 系列

主程式在 [work/wd24fw/firmware](../work/wd24fw/firmware)，基於 OpenDM40 0.4.1，保留上游授權。只有一個 Cortex-M4 更新檔，沒有依機型開關編譯。韌體程式使用原量測設定和校正記錄。語言碼放在設定第一個資料字的 bit 30 與 31，0 為繁中，1 為簡中，2 為英文，3 讀取時視為 0。設定檔長度與版本維持相容。

## 版本與資料格式

WD21 是第一個公開版本。WD24 已包含三欄統計、趨勢圖與一般 CSV 記錄的主題顯示，並修正從功率檔切回其他檔位時的畫面殘留。保留 `work/wd21fw` 和 `work/wd23fw` 供對照測試。編輯器沿用 `work/wd21-studio` 目錄。

WD21、WD23 與 WD24 共用相同的 WDANIM.DAT 和 WDLANG.DAT。編輯器利用 WDSKIN.DAT 第 0 頁既有的保留空間，在位移 438 至 441 寫入 00 4C 47 nn。nn 等於 01、02、03，分別請求繁中、簡中、英文。預設四個位元組全為零，代表不變。還原、未知值及無效資料不會改動語言。匯入時先驗證整份素材，再完成目錄提交，最後才套用語言。開機不再套用主題裡的語言碼，以保留之後的機身設定。頁尾 CRC 和檔案長度規則維持不變。

萬用表七鍵由 dragon::keys 繪製。動態圖示使用 tint(0xde3c)，一般文字使用 tint(TEXT)，選取時兩者使用 tint(INK)。每次只繪製最終顯示的標籤。切換到溫度或導通時，直接選擇對應字圖，並保留語言檔不可用時的舊版圖集。預覽只覆蓋文字區，符號沿用按鍵圖示配色。

## 編輯器快速開始

使用 Node.js 24，在專案根目錄執行下列指令。單純建置編輯器只用到 Node.js 內建模組。

```sh
node work/wd21-studio/build.cjs
python tools/package.py --check
```

網頁只部署 `docs/`。更新角色、色票和字圖時，留意角色原設計 [ZipZipPipe](https://www.pixiv.net/artworks/148186519) 的署名與非商用條件，並檢查範本 ZIP 內的 CREDITS.txt。

## 重建與檢查

- 在原始碼根目錄執行 `node work/wd21-studio/build.cjs`，會同時產生 `docs/index.html` 和 `outputs/WD24/WaifuMeter.html`。Claude 的兩份配色素材放在 `work/claude-skins/`。其餘角色、圖示和模擬畫面也都從 `work/` 讀取。
- 語言包已內附在 work/wd24fw/firmware/src/WDLANG.DAT。僅在需要改字圖時執行 `node work/wd19-pack.cjs`，同時更新 wd19_pack.rs。若更動語言包，請確認包裝程式及編輯器指向對應的語言檔，同步更新網頁的長度、CRC、索引和內嵌語言包，再重建編輯器。生成器使用 Windows 字型、Node.js 24 和 @napi-rs/canvas。不同字型檔可能改變輸出，必須讓韌體和語言包的校驗碼一致。畫面字圖來源是兩份 wd19-zh-*.json。每個中文字庫有 511 個鍵，每鍵兩種尺寸。兩個索引都採用相對位址，兩份字庫的起始位址相隔 106 個 4 KiB 區塊。固定標籤緊接在後，共三組，每組 48 槽，每槽 256 位元組，45 槽有使用。英文一般文字由原字型繪製。
- 韌體建置使用 PowerShell 7、Windows GNU 版 Rust / Cargo 1.99.0，含 rust-src、LLVM tools、thumbv7em-none-eabihf 目標及對應 Cargo 離線快取。工具鏈放在 work/rust-local，快取在 work/arm-cargo。將環境變數 WAIFUMETER_PYTHON 指向 Python 3 執行檔。也可把 WAIFUMETER_TOOLROOT 指向外部工具目錄，它需包含 rust-local、arm-cargo 與 arm-rustup。工作目錄需可寫。工具鏈、作業系統字型與套件不在本包內。

## 重建韌體

在專案根目錄開啟 PowerShell 7 執行以下命令。用獨立的 PowerShell 程序執行建置與封裝，讓每個指令都從根目錄開始。

```powershell
pwsh -NoProfile -File ./work/wd24-build.ps1
pwsh -NoProfile -File ./work/wd24-finalize.ps1
Get-FileHash work/arm-check-wd24/DM40WD24.BIN, downloads/DM40WD24.BIN
```

二者的 SHA-256 應一致。編譯選項和編譯器版本會影響尺寸。請保留 `link-native.x` 空間門檻、`arm-check.py` 堆疊檢查、封裝往返比對及 `pa5-elf.py` 檢查。發布包只收錄驗證過的韌體。若要發行不同版本，請先重跑測試並更新 `tools/package.py` 中的檔案清單、大小與雜湊。

## 量測畫面測試

`dragon.rs` 引入 `wd22_stats.rs`，包含三欄統計和最近 108 個趨勢點的顯示。趨勢圖重用既有圖表資料，穩定顯示期間最多每 200 毫秒更新一次。一般 CSV 寫入共用緩衝區時，`app.rs` 延後繪製最新數字和統計切換。量測、CSV 編碼與寫入仍走原流程。

在功率檔搜尋電流量程時，`pw_rng_key` 會記住畫面上的提示。WD24 在 `App::func_changed` 清除此狀態，避免下一檔的第一筆讀值在新畫面上擦掉舊提示範圍。留在功率檔時仍由原邏輯移除提示。

以下指令使用合成校正記錄與模擬磁碟，無須連接儀器。完成上面的建置後，準備 Python 3、Unicorn 2.1.4 和 Capstone 5.0.7。設定 `WAIFUMETER_TOOLROOT` 時請使用絕對路徑。

```powershell
$env:WD24_TEST_EXPORT=(Resolve-Path work/wd24-editor-shots/English.dat).Path
python -B work/wd24-model-test.py
python -B work/wd24-model-test.py keys
python -B work/wd24-model-test.py lg
python -B work/wd24-first-install.py
python -B work/wd24-toggle-arm.py
python -B work/wd24-csv-arm.py wd24 ABC --queued
python -B work/wd24-pw-test.py wd24 ABC 012345 --check
python -B work/wd24-pw-test-analog/samples.py wd24 A 04 --check
node work/wd24-upload.cjs
node work/wd24-compat.cjs wd21
node work/wd24-compat.cjs wd23
node work/wd24-ui.cjs
node work/wd24-ui.cjs work/wd15-probe.DAT
node work/wd24-perf.cjs
```

[驗證紀錄](VERIFICATION.md)列出測試項目和數據。雙向更新測試直接讀取 `downloads/` 中的 WD21、WD23 與 WD24 韌體，檢查虛擬 USB 傳送與錯誤處理。

## 更新編輯器及首裝包

變更萬用表繪圖程式後，將主機版 Rust 編譯器及其工具目錄加入 PATH，執行 `node work/wd21-studio/render-meter.cjs` 重新產生 `meter-scenes.json`。只改網頁時可直接使用倉庫內的預覽資料。

```powershell
node work/wd21-studio/build.cjs
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tools/pages-test.cjs
node work/wd24-meter-test.cjs
python -B tools/package.py
python -B tools/package.py --check
```

測試會啟動本機 HTTP 伺服器，檢查專案子路徑、匯出和署名。可用 `CHROME_PATH` 指向已安裝的 Chrome。發布前請核對[第三方素材及授權](../NOTICE.md)，並將 `docs/index.html` 及含有其 SHA-256 的 `downloads/SHA256SUMS.txt` 同步更新。
