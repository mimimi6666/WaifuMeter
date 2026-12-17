# WD24 驗證紀錄 · ALIENTEK DM40 系列

**DM40A 已在實機確認 WD24 切檔後畫面完整。** DM40B 和 DM40C 已通過 WD24 的 ARM 模擬，目前兩者的實機回報來自 WD23。 下表為離線回歸測試，採用合成讀值與模擬磁碟。實機安裝成功不代表量測精度、電氣保護或長時間記錄已通過認證。

## 核對下載檔

在專案根目錄執行 `python -B tools/package.py --check`，檢查韌體和兩份 DAT 的大小、SHA-256、首裝 ZIP 內每個檔案及[下載清單](../downloads/SHA256SUMS.txt)。公開版的韌體為 `DM40WD24.BIN`，共 634,880 位元組。

## 從功率檔切到其他檔位

在「搜尋電流量程」提示顯示時切到電壓、電流、電阻、電容、二極體和頻率。比對第一筆讀值處理前後的畫面，並用完整重繪的檔名和量程作為對照。三款機型共 18 組，提示清除步驟在新畫面上誤改的像素均為 0。[DM40A](checks/wd24-check-pw-A.log) · [DM40B](checks/wd24-check-pw-B.log) · [DM40C](checks/wd24-check-pw-C.log)

另在 DM40A 模擬中為電壓與二極體注入 2.5000 V、0.6412 V 的合成顯示值，核對[帶有讀值的畫面](checks/wd24-analog.log)。[留在功率檔](checks/wd24-check-stay.log)時，原提示仍能正常清除。這些測試只驗證畫面更新。

## 一般 CSV 記錄

三款機型各從萬用表下滑啟動記錄，確認角色和 REC 紅點仍可見。測試切到趨勢圖，模擬寫入期間再點一下，同時把讀值由 2.5000 V 改成 3.5000 V。寫入完成後核對顯示是否回到三欄統計及最新讀值，再下滑停止。每組檢查 3 次寫入、4 筆讀值、兩份 FAT 和檔案校驗碼。[查看 ARM 執行紀錄](checks/wd24-check-csv.log)

韌體會在記錄占用共用緩衝區時暫緩重畫畫面，連續點兩次會互相抵消。高速記錄、功率、詳細頁及需要專用畫面的警告仍有各自的顯示邏輯。

| 項目 | 可重現的檢查 |
| --- | --- |
| 韌體與記憶體 | [連結、堆疊](checks/wd24checks.log) · [ELF](checks/wd24-elf.log) |
| 開機 | [18 組 ARM 啟動](checks/wd24-check-boot.log) · [12 組首裝](checks/wd24-check-first.log) |
| 介面 | [統計區點按與邊界](checks/wd24-check-tap.log) · [69 組按鍵](checks/wd24-check-keys.log) · [白龍](checks/wd24-check-gui.log)及[自訂主題](checks/wd24-check-skin.log)各 96 張畫面 |
| 匯入與更新 | [10 組語言請求](checks/wd24-check-lang.log) · [150 組虛擬 USB 素材傳送](checks/wd24-check-usb.log) · [WD21、WD23 分別與 WD24 雙向傳送，每方向 13 組](checks/wd24-compat.log) |
| 編輯器 | [桌機與手機](checks/wd24-pages.log) · [兩位角色、七鍵及三語](checks/wd24-meter.log) |
| 顯示傳輸量 | [測試紀錄](checks/wd24-check-perf.log) · [15 組讀值重播的對照表](checks/wd24-steady.csv) |

顯示測試對相同的 15 段讀值，比較 WD21、WD24 三欄統計和 WD24 趨勢圖的 LCD 傳輸量。每段模擬 10 秒，核對量程條像素與外部素材讀取次數。這些數據不含實際 CSV 快閃記憶體寫入時間，不能直接推算真機幀率或取樣速度。

[重現測試](DEVELOPMENT.md) · [安裝指南](FIRST-INSTALL.md) · [WD23 歷史驗證紀錄](https://github.com/mimimi6666/WaifuMeter/blob/v0.4.1-wd23/guide/VERIFICATION.md) · [WD21 歷史驗證紀錄](https://github.com/mimimi6666/WaifuMeter/blob/0f7a00dfa9f003d7ed9fff7c5ef10a643fd1d3c7/guide/VERIFICATION.md)
