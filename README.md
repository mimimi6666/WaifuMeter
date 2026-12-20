# WaifuMeter · DM40 系列互動主題韌體

[![WaifuMeter，白龍娘陪你量測。支援 DM40A、DM40B、DM40C](guide/images/waifumeter.png)](https://mimimi6666.github.io/WaifuMeter/)

<p align="center">
  <a href="https://mimimi6666.github.io/WaifuMeter/"><strong>線上編輯器 ↗</strong></a>　·　
  <a href="https://github.com/mimimi6666/WaifuMeter/raw/refs/heads/main/downloads/WaifuMeter-WD28-First-Install.zip"><strong>WD28 首裝包</strong></a>　·　
  <a href="https://github.com/mimimi6666/WaifuMeter/raw/refs/heads/main/downloads/DM40WD28.BIN"><strong>單檔升級 BIN</strong></a>　·　
  <a href="guide/FIRST-INSTALL.md">安裝指南</a>　·　
  <a href="downloads/SHA256SUMS.txt">SHA-256</a>
</p>

**WaifuMeter** 讓 ALIENTEK DM40 的萬用表畫面多了一位會呼吸、眨眼、回應觸摸的夥伴。在[線上編輯器](https://mimimi6666.github.io/WaifuMeter/)選 **Claude**，點預覽畫面右側的小衣架，就能試穿第二套服裝。也可以換上自己畫的角色，搭配喜歡的配色。

這是基於 [OpenDM40 0.4.1](https://github.com/opendm40/opendm40) 的第三方韌體。**DM40A、DM40B、DM40C** 共用一份韌體，開機自動辨識機型。已安裝 WaifuMeter 且角色、語言正常的使用者，[更新單一 BIN](#upgrade) 即可。

## 新功能 · 交流電壓與電流諧波分析

想知道波形哪裡變形？點主選單的 **諧波分析**，選擇 **交流電壓** 或 **交流電流**。確認插孔提示後，先用自動量程觀察 50 或 60 Hz 附近的訊號。點右側 **波形**，就能把實測曲線和基波正弦放在一起看。

| 頻譜 · 點 H3 看第三次諧波 | 疊圖 · 看兩個週期的波形 |
| :---: | :---: |
| ![方波的第三次諧波約為基波的三分之一](guide/images/harm-square.png) | ![實線是方波，虛線為同頻率和相位的基波正弦](guide/images/harm-plot-v-square.png) |

*上圖是同一組方波的韌體模擬畫面。點右下角 **H2-H25** 可回到頻譜。*

- **凍結比較**　點 RUN 暫停，再點左側 THD-F，來回查看同一筆資料。右側 CSV 可儲存諧波數值。
- **沿用檔位**　在 DMM Wave 擷取中長按右下角 FFT 標題，即可沿用目前的量程進入分析。
- **找到設定**　點主選單的「更多功能」或向上滑，第二頁有雙顯模式、圖庫與設定。

本版在 DM40A 上以 60 Hz 低壓訊號測過正弦波、方波、三角波與鋸齒波。本版的交流電流分析及 DM40B、DM40C 尚待實機驗證。[圖解操作與判讀](guide/HARMONICS.md) · [四種波形的實測結果](guide/VERIFICATION.md) · [發行說明](https://github.com/mimimi6666/WaifuMeter/releases/tag/v0.4.1-wd28)

## 記錄 CSV 時也看得到角色

| 三欄統計 · 預設畫面 | 迷你趨勢圖 · 點一下切換 |
| :---: | :---: |
| ![記錄中，量程條下方有 REC 紅點，底下依序顯示最小值、平均值與最大值](guide/images/tw-csv-stats.png) | ![同一筆讀值改以迷你趨勢圖呈現，左邊保留最大值與最小值](guide/images/tw-csv-trend.png) |

- **看趨勢**　在萬用表左下方點一下「最小、平均、最大」就能看曲線。再點一下回到三欄統計。
- **記錄 CSV**　在萬用表頁向下滑一次，等啟動提示消失後，量程條下方會出現 **REC** 和閃爍紅點。再次下滑停止，等候儲存完成。記錄期間也能切換統計與趨勢圖。
- **換裝與保持**　點右側衣架可切換服裝，正下方的暫停鍵可保持讀值。兩個方形按鍵靠右排列，左側留給統計和曲線。

上圖為韌體模擬畫面。一般 CSV 寫檔時，畫面可能短暫停在上一筆，寫完就會補上最新讀值。高速記錄、功率、詳細模式及部分警告仍會顯示專用畫面。

<a id="install"></a>

## 安裝或升級，該下載哪個檔案？

**從舊版 WaifuMeter 升級**　若角色與語言都正常，只要[下載 DM40WD28.BIN](https://github.com/mimimi6666/WaifuMeter/raw/refs/heads/main/downloads/DM40WD28.BIN)，做完 [01 B](#upgrade) 即可。原本的角色、語言和自訂主題 DAT 都能沿用。

**第一次安裝**　[下載 WD28 首裝包 ZIP](https://github.com/mimimi6666/WaifuMeter/raw/refs/heads/main/downloads/WaifuMeter-WD28-First-Install.zip) 後，在電腦解壓縮。原廠機能直接安裝，無須先刷其他版本或 OpenDM40。

| 你在儀器上看到什麼？ | 怎麼做？ |
| --- | --- |
| 原廠選單有 **USB Connect** | 從 [01 A 原廠機](#stock) 開始，再做 02、03 |
| 已裝 OpenDM40，選單有 **USB disk** | 從 [01 B 已裝 OpenDM40](#opendm40) 開始，再做 02、03 |
| 裝置資訊已顯示 **`0.4.1-wd28`** | 免重刷。缺角色或語言就[補素材](#assets)，想換外觀直接[編輯主題](#themes) |

## 安裝圖解

**首裝一包下載，三次傳送。** 只有第一個檔案是韌體。裝好白龍和三語後就能使用，預設主題不需要 `WDSKIN.DAT`。

![依序裝 DM40WD28.BIN、WDANIM.DAT、WDLANG.DAT。第一階段仍是曲線頁，第二階段出現白龍，第三階段可切到英文](guide/images/install-sequence.png)

*上圖為首裝流程示意。第一次只裝完 BIN 時還看不到白龍，請繼續裝素材。*

> [!WARNING]
> 開始前請充足電、停止量測與記錄，移除表筆、探棒與訊號線，只接 USB。先備份記錄和原主題，核對[檔案雜湊](downloads/SHA256SUMS.txt)。更新期間保持供電。請勿把 ZIP 或整個資料夾拖進儀器。

### 01　安裝韌體，A、B 擇一

<a id="stock"></a>

**A　原廠機**

1. 進入 **Settings → Other Settings → USB Connect**，接上 USB。將 `DM40WD28.BIN` 單獨複製到儀器磁碟最上層。如已有其他 `dm40*.bin`，請先停止並核對檔案。
2. 在電腦安全退出磁碟，關機再開機。首次啟動至少 10 秒內請勿關機。若仍在更新或載入，請繼續等候。
3. 進入量測畫面後，確認裝置資訊顯示原機型與 `0.4.1-wd28`。把儀器的 `INFO` 資料夾完整備份到電腦，私下保存。接著直接做 **02**。

<a id="upgrade"></a>
<a id="opendm40"></a>

**B　已裝 WaifuMeter 或 OpenDM40**

1. 先充足電、停止量測與記錄、拔除所有表筆與訊號線，只接 USB。將 `INFO` 資料夾備份到電腦，核對[檔案雜湊](downloads/SHA256SUMS.txt)。
2. 在 **設定 → 其他 → USB 磁碟** 選 **電腦可編輯**。英文介面對應 **Settings → Other → USB disk → PC can edit (replug)**。保持開機，拔線等磁碟消失後再接回。
3. 將 `DM40WD28.BIN` 單獨複製到儀器磁碟最上層。看到 **Firmware received. Install it now?**，請在 60 秒內點螢幕上的 **Yes**。
4. 持續供電，等儀器自行重啟。確認原機型與 `0.4.1-wd28`。**從舊版 WaifuMeter 升級且角色、語言正常，到這裡就完成了。** 首次安裝請繼續做 **02**。

<a id="assets"></a>

### 02　讓白龍出現在萬用表上

更新後，從主選單點「更多功能」即可找到「設定」。

![進入設定的其他頁，點 USB 磁碟。從即時更新（唯讀）切到電腦可編輯（需重接），保持開機拔插 USB](guide/images/usb-steps.png)

1. 在 **設定 → 其他 → USB 磁碟** 點到 **電腦可編輯**。保持開機，拔掉 USB，等磁碟消失再接回。
2. 只複製 [WDANIM.DAT](https://github.com/mimimi6666/WaifuMeter/raw/refs/heads/main/work/WDANIM.DAT) 到磁碟最上層。等儀器顯示儲存成功，例如 `Art OK. Restart`。
3. 安全退出磁碟，拔線再關機重開。到萬用表頁確認白龍出現。即使打算使用別的角色，也要保留這份基礎素材。

### 03　安裝三語字圖

照 **02** 的方式切換 USB、傳檔並重開機，這次只傳 [WDLANG.DAT](https://github.com/mimimi6666/WaifuMeter/raw/refs/heads/main/work/wd28fw/firmware/src/WDLANG.DAT)。重開後進入 **設定 → 其他 → 語言**，試著切換繁中、簡中或 English，核對 MENU 主頁與萬用表底部七鍵。

> [!TIP]
> 每次重開機，USB 都會回到唯讀。下一次傳檔前要重新選「電腦可編輯」並拔插 USB。每次只傳一個 DAT。

<a id="themes"></a>

## 用編輯器做第一個主題

[開啟線上編輯器](https://mimimi6666.github.io/WaifuMeter/)　·　[下載離線版 HTML](https://github.com/mimimi6666/WaifuMeter/raw/refs/heads/main/docs/index.html)

想先看記錄中的樣子？點預覽機身下方的 **CSV**，再點左下角統計區看趨勢圖。網頁使用示範讀值，不會啟動實機記錄。

[![編輯器操作順序。右上選 Claude，左上調整配色與背景，預覽上方指定儀器語言，右上匯出 WDSKIN.DAT](guide/images/editor-steps.png)](https://mimimi6666.github.io/WaifuMeter/)

1. **選角色**　左上選機型，右上選「白龍娘」或「Claude」。圖中是 Claude 搭配「橙花書房」。
2. **看配色**　從 8 組配色開始。點預覽中的萬用表、示波器或訊號源，檢查文字和曲線是否清楚。連點電壓或電流鍵可以試看交直流符號。
3. **選儀器語言**　「不變」會保留機身設定。指定語言會在匯入主題時套用一次。頁首的「網頁」只切換編輯器語言。
4. **匯出主題**　按右上角「匯出 WDSKIN.DAT」。在已裝好固定素材的儀器上，照 **02** 的傳檔方式只傳這一份，重開後查看效果。

若離線版顯示程式碼，請將連結另存為 `index.html`，再用瀏覽器開啟。圖片在瀏覽器內處理。可用「開啟素材包」重開已匯出的 DAT。請另外保留原圖，離開分頁後無法還原匯入前的高解析度圖片與調整紀錄。

### 換上自己的角色

![角色編輯區。左側立繪有 E 與 N 兩個橙框，右側可套用觸摸區，底部有製圖範本](guide/images/character-guide.png)

- **做圖**　往下到「角色編輯」，按「下載範本」取得 `1152 × 2144` PNG。想用 AI 協助繪製，可選「精簡模板包」取得提示詞。保留上方兩套服裝和下方 28 格的位置，包含 16 種表情及 12 格眨眼。
- **對位**　按「匯入整張圖」，對齊眉眼與嘴，勾「換底色檢查」看髮絲邊緣。按「套用變更」後，同一分頁還能按「繼續編輯」微調。
- **試玩**　拖曳橙色 E、N 框，拉右下角調整範圍，按「套用觸摸區」。在預覽中三秒內各點兩區一次，就能召喚小夥伴。展開「手勢與表情」還能試長按、順摸、逆摸與換裝。

## 常見問題

<details>
<summary><strong>只裝 WDLANG.DAT 可以嗎？</strong></summary>

它只提供三語字圖。首次安裝還需要韌體和基礎素材。若已看到角色，切英文後仍有中文按鍵，可先補語言包。

</details>

<details>
<summary><strong>為什麼不一起複製三個檔案？</strong></summary>

原廠 USB 和 WaifuMeter 可編輯磁碟的處理方式不同。預放固定素材已通過模擬，尚未驗證原廠機完整傳送流程。請依上方順序操作，尤其不要在原廠磁碟預放自訂主題。

</details>

<details>
<summary><strong>出現 Art rejected 或持續重啟怎麼辦？</strong></summary>

拒收素材時先核對檔名、檔案大小與 SHA-256。仍在更新時維持供電。若持續重啟，停止傳送其他檔案，參考[安裝與復原](guide/FIRST-INSTALL.md)及 [OpenDM40 更新載入器說明](https://github.com/opendm40/opendm40/blob/main/docs/manual/README.md#install-a-file-from-the-update-loader)。請勿格式化或使用他人的校正備份。

</details>

## 開發與驗證

[開發指南](guide/DEVELOPMENT.md) · [韌體](work/wd28fw/firmware) · [編輯器](work/wd21-studio) · [Pages 部署](guide/PAGES.md) · [驗證紀錄](guide/VERIFICATION.md) · [上游安裝手冊](https://github.com/opendm40/opendm40/blob/main/docs/manual/README.md#getting-started)

測試包含三機型的開機模擬、CSV 寫入與讀值更新、ARM 按鍵繪製、虛擬素材傳送及瀏覽器匯出。預覽讀值為示意，未驗證實際量測精度或電氣安全。回報問題時請提供機型、版本、重現步驟與遮蔽個資的截圖，請勿上傳序號、`INFO`、`DEBUG`、磁碟映像或校正備份。

## 致謝與授權

- GPT 白龍娘與 Claude 原角色設計出自 **[ZipZipPipe《AI娘化》](https://www.pixiv.net/artworks/148186519)**。使用或分享相關圖像與衍生作品時，**請保留署名，僅限非商用**。
- 感謝 [OpenDM40](https://github.com/opendm40/opendm40) 的開發者。程式碼採 [MIT](LICENSE) 授權。角色、原廠點陣字型與其他字圖的使用範圍另見[素材及第三方聲明](NOTICE.md)。
