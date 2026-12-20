# WaifuMeter WD28 原始碼 · DM40 系列

主程式在 [work/wd28fw/firmware](../work/wd28fw/firmware)，基於 OpenDM40 0.4.1，保留上游授權。DM40A、DM40B、DM40C 共用同一份 Cortex-M4 韌體。開機時讀取各機原有的量測設定和校正記錄。語言碼放在設定第一個資料字的 bit 30 與 31，0 為繁中，1 為簡中，2 為英文，3 讀取時視為 0。設定檔長度與版本維持相容。

## 版本與資料格式

WD28 新增交流電壓與電流諧波分析、基波正弦疊圖與諧波 CSV。倉庫保留 WD21、WD23、WD24 的原始碼與韌體，方便重跑跨版本傳輸測試。編輯器沿用 `work/wd21-studio` 目錄。

WD21、WD23、WD24 與 WD28 共用相同的 WDANIM.DAT 和 WDLANG.DAT。編輯器利用 WDSKIN.DAT 第 0 頁既有的保留空間，在位移 438 至 441 寫入 00 4C 47 nn。nn 等於 01、02、03，分別請求繁中、簡中、英文。預設四個位元組全為零，代表不變。還原、未知值及無效資料不會改動語言。匯入時先驗證整份素材，再完成目錄提交，最後才套用語言。開機不再套用主題裡的語言碼，以保留之後的機身設定。頁尾 CRC 和檔案長度規則維持不變。

萬用表七鍵由 dragon::keys 繪製。動態圖示使用 tint(0xde3c)，一般文字使用 tint(TEXT)，選取時兩者使用 tint(INK)。每次只繪製最終顯示的標籤。切換到溫度或導通時，直接選擇對應字圖，並保留語言檔不可用時的舊版圖集。預覽只覆蓋文字區，符號沿用按鍵圖示配色。

## 編輯器快速開始

使用 Node.js 24，在專案根目錄執行下列指令。單純建置編輯器只用到 Node.js 內建模組。

```sh
node work/wd21-studio/build.cjs
python tools/package.py --check
```

網頁只部署 `docs/`。更新角色、色票和字圖時，留意角色原設計 [ZipZipPipe](https://www.pixiv.net/artworks/148186519) 的署名與非商用條件，並檢查範本 ZIP 內的 CREDITS.txt。

## 重建與檢查

- 在原始碼根目錄執行 `node work/wd21-studio/build.cjs`，會同時產生 `docs/index.html` 和 `outputs/WD28/WaifuMeter.html`。Claude 的兩份配色素材放在 `work/claude-skins/`。其餘角色、圖示和模擬畫面也都從 `work/` 讀取。
- 語言包已內附在 work/wd28fw/firmware/src/WDLANG.DAT。僅在需要改字圖時執行 `node work/wd19-pack.cjs`，同時更新 wd19_pack.rs。若更動語言包，請確認包裝程式及編輯器指向對應的語言檔，同步更新網頁的長度、CRC、索引和內嵌語言包，再重建編輯器。生成器使用 Windows 字型、Node.js 24 和 @napi-rs/canvas。不同字型檔可能改變輸出，必須讓韌體和語言包的校驗碼一致。畫面字圖來源是兩份 wd19-zh-*.json。每個中文字庫有 511 個鍵，每鍵兩種尺寸。兩個索引都採用相對位址，兩份字庫的起始位址相隔 106 個 4 KiB 區塊。固定標籤緊接在後，共三組，每組 48 槽，每槽 256 位元組，45 槽有使用。英文一般文字由原字型繪製。
- 韌體建置使用 PowerShell 7、Windows GNU 版 Rust / Cargo 1.99.0，含 rust-src、LLVM tools、thumbv7em-none-eabihf 目標及對應 Cargo 離線快取。工具鏈放在 work/rust-local，快取在 work/arm-cargo。將環境變數 WAIFUMETER_PYTHON 指向 Python 3 執行檔。也可把 WAIFUMETER_TOOLROOT 指向外部工具目錄，它需包含 rust-local、arm-cargo 與 arm-rustup。工作目錄需可寫。工具鏈、作業系統字型與套件不在本包內。

## 重建韌體

在專案根目錄開啟 PowerShell 7 執行以下命令。用獨立的 PowerShell 程序執行建置與封裝，讓每個指令都從根目錄開始。

```powershell
pwsh -NoProfile -File ./work/wd28-build.ps1
pwsh -NoProfile -File ./work/wd28-finalize.ps1
Get-FileHash work/arm-check-wd28/DM40WD28.BIN, downloads/DM40WD28.BIN
```

已使用本目錄原始碼與上述指令重建 634,752 位元組的 WD28，SHA-256 與發布檔一致。此版本使用 Rust 1.99.0（b940084d7）、LLVM 23.1.1 和隨附的 [Cortex-M4 目標描述](../work/wd28fw/thumbv7em-none-eabihf.json)。建置腳本會以 `cargo rustc` 為主程式套用額外 LLVM 選項，並以 `-Zbuild-std=core` 重建核心函式庫。請保留 `link-native.x` 空間門檻、`arm-check.py` 堆疊檢查、封裝往返比對及 `pa5-elf.py` 檢查。若要發行不同版本，請先重跑測試並更新 `tools/package.py` 中的檔案清單、大小與雜湊。

## 諧波分析的資料流

1. [dmm.rs](../work/wd28fw/firmware/src/dmm.rs) 的 `harmonic_cal` 依實際輸入和量程選擇交流有效值增益與偏移，沿用一般交流檔的校正來源。[app_harmonic.rs](../work/wd28fw/firmware/src/app_harmonic.rs) 另保留原本的波形換算供自動量程與過載判斷使用。
2. [harmonics.rs](../work/wd28fw/firmware/src/harmonics.rs) 每窗取 1,920 筆原始 ADC 資料，取樣率 9,600 Hz。先去除直流成分，以整窗交流有效值套用一次偏移，再按比例換算各階。經 Hann 加窗與 Goertzel 運算取得 H1 到 H25，最多平均四窗的功率。THD-F 的分子只計 H2 至 H25。
3. [harmonic_ui.rs](../work/wd28fw/firmware/src/harmonic_ui.rs) 保留加窗前的末尾 610 筆，依基波正向過零時間取出最近的兩個週期。兩條線共用縱軸，參考線的振幅與相位來自同一窗的 H1。疊圖與 FFT 共用工作區，畫面分段更新。
4. [scope_csv.rs](../work/wd28fw/firmware/src/scope_csv.rs) 將暫停時的數值寫成快照。匯出共 30 欄，含基頻、H1 有效值、THD-F、平均窗數、弱訊號旗標、H2 至 H25 百分比和機型。CSV 不含逐點波形。

## 量測畫面測試

`dragon.rs` 引入 `wd22_stats.rs`，包含三欄統計和最近 108 個趨勢點的顯示。趨勢圖重用既有圖表資料，穩定顯示期間最多每 200 毫秒更新一次。一般 CSV 寫入共用緩衝區時，`app.rs` 延後繪製最新數字和統計切換。量測、CSV 編碼與寫入仍走原流程。

在功率檔搜尋電流量程時，`pw_rng_key` 會記住畫面上的提示。WD24 在 `App::func_changed` 清除此狀態，避免下一檔的第一筆讀值在新畫面上擦掉舊提示範圍。留在功率檔時仍由原邏輯移除提示。

完成上面的建置後，在專案根目錄執行離線測試。測試只用合成資料與模擬磁碟，無須連接儀器或私人的校正備份。設定 `WAIFUMETER_TOOLROOT` 時請使用絕對路徑。

```powershell
pwsh -NoProfile -File ./work/wd28-check-dsp.ps1
node work/wd28-compat.cjs wd21
node work/wd28-compat.cjs wd23
node work/wd28-compat.cjs wd24
```

第一項會執行三組主機端 Rust 測試，涵蓋合成訊號、校正增益與偏移、失鎖與削波、疊圖相位及 CSV 數值往返。後三項用建置出的 WD28 與 `downloads/` 內各版韌體，測試雙向 USB 傳輸及錯誤處理。每個版本共 26 項，涵蓋破碎檔案、磁碟滿、內容損壞、中斷與取消。這些測試不會寫入實機。另見[驗證紀錄](VERIFICATION.md)。

## 更新編輯器及首裝包

變更萬用表繪圖程式後，將主機版 Rust 編譯器及其工具目錄加入 PATH，執行 `node work/wd21-studio/render-meter.cjs` 重新產生 `meter-scenes.json`。只改網頁時可直接使用倉庫內的預覽資料。

```powershell
node work/wd21-studio/build.cjs
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tools/pages-test.cjs
node work/wd28-meter-test.cjs
python -B tools/package.py
python -B tools/package.py --check
```

測試會啟動本機 HTTP 伺服器，檢查專案子路徑、匯出和署名。可用 `CHROME_PATH` 指向已安裝的 Chrome。發布前請核對[第三方素材及授權](../NOTICE.md)，並將 `docs/index.html` 及含有其 SHA-256 的 `downloads/SHA256SUMS.txt` 同步更新。
