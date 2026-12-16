# WaifuMeter

為 **ALIENTEK DM40A、DM40B、DM40C** 製作的互動主題韌體與瀏覽器編輯器，基於 [OpenDM40](https://github.com/opendm40/opendm40) 0.4.1。角色會眨眼、呼吸，並回應觸碰和量測狀態。底部七鍵會保留檔位符號，選取時自動切換配色。

**內建 GPT 白龍娘與 Claude 原設計 · [ZipZipPipe](https://www.pixiv.net/artworks/148186519)**　需署名、僅限非商用。程式碼採用 MIT，角色圖像另依[素材聲明](NOTICE.md)使用。

[首裝包](downloads/WaifuMeter-WD21-First-Install.zip) · [安裝指南](guide/FIRST-INSTALL.md) · [離線編輯器](docs/index.html) · [開發指南](guide/DEVELOPMENT.md) · [GitHub Pages](guide/PAGES.md)

![WD21 萬用表測試畫面，未選取的°C/F和導通標誌保留圖示顏色](guide/images/en-dmm-symbols.png)

## 從哪裡開始

| 目前狀態 | 需要的檔案 |
| --- | --- |
| 原廠，第一次使用白龍 | [下載首裝包](downloads/WaifuMeter-WD21-First-Install.zip)，先在電腦解壓縮。依[安裝指南](guide/FIRST-INSTALL.md)分次傳送。 |
| 已裝 WD20，角色及三語都正常 | 只需 [DM40WD21.BIN](downloads/DM40WD21.BIN)。 |
| WD21 沒有角色 | 安裝基礎素材 [WDANIM.DAT](work/WDANIM.DAT)。 |
| WD21 切到英文卻還有中文按鍵 | 補上 [WDLANG.DAT](work/wd21fw/firmware/src/WDLANG.DAT)，重開機。 |
| WD21 想換角色、配色或背景 | 從編輯器匯出 `WDSKIN.DAT`，在機身匯入即可。 |

點 GitHub 檔案頁的 **Download raw file** 下載個別檔案。只有 `.BIN` 是韌體。預設白龍不需要 `WDSKIN.DAT`，也不需另外安裝上游韌體。原廠 USB Connect 和 WD21「電腦可編輯」的行為不同，請勿把整包拖入儀器。

## 網頁編輯器

開啟已部署的 Pages 網址，或下載 `docs/index.html` 到電腦，再用瀏覽器開啟。圖片和匯出檔案在本機處理，請在關閉頁面前匯出成品並另存原始圖片。

1. 從白龍娘或 Claude 開始，也能匯入自己的角色圖。調整去背、對位、兩套衣裝、16 種表情和 12 格眨眼差分。
2. 點預覽螢幕切換量測頁面和檔位。試玩手勢、測試小夥伴，選擇配色或更換主頁及示波器浮水印。
3. 網頁語言控制工具介面。儀器語言選「不變」保留機身設定，或指定匯入主題時套用一次的語言。
4. 匯出 `WDSKIN.DAT`，在運行 WD21 的儀器上單獨匯入。只換主題不需重刷韌體。

![WaifuMeter 編輯器，繁中操作介面搭配英文儀器預覽](guide/images/editor.png)

## 驗證範圍

- **實機**　DM40A 已有 WD20 升級到 WD21、按鍵顏色恢復正常的使用回報。DM40B、DM40C 只有離線測試結果。機型自動辨識不代表三款硬體規格相同。
- **開機**　[12 組首次開機模擬](guide/checks/first-install.log)涵蓋無素材、基礎素材、兩個固定 DAT 及分散儲存。從載入器完成安裝後開始模擬，未執行原廠 USB 傳送或原廠載入器。
- **操作**　[ARM 按鍵繪圖](guide/checks/keys.log) · [虛擬素材傳輸](guide/checks/wd21-upload.log) · [瀏覽器測試](guide/checks/pages.log)。預覽讀值為示意。這些檢查不驗證實際量測精度或電氣安全。

## 開發及貢獻

- [網頁原始碼](work/wd21-studio) · [韌體原始碼](work/wd21fw/firmware) · [安裝包驗證](tools/package.py) · [測試範圍](guide/VERIFICATION.md) · [SHA-256 核對值](downloads/SHA256SUMS.txt) · [部署方式](guide/PAGES.md)
- 回報問題時請附機型、韌體版本、重現步驟與遮蔽個人資料的截圖。請勿上傳 `INFO`、`DEBUG`、完整磁碟映像、裝置序號或校正資料。
- 本專案為獨立第三方修改。預先編譯的韌體包含上游的原廠點陣字型，這部分另有授權限制。程式與素材的授權範圍見 [LICENSE](LICENSE) 和 [第三方聲明](NOTICE.md)。