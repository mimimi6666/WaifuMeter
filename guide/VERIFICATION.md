# WD23 驗證紀錄 · ALIENTEK DM40 系列

**DM40A、DM40B、DM40C 都有實機刷入成功的回報。** 下表為離線回歸測試，採用合成讀值與模擬磁碟。實機安裝成功不代表量測精度、電氣保護或長時間記錄已通過認證。

## 核對下載檔

在專案根目錄執行 `python -B tools/package.py --check`，檢查韌體和兩份 DAT 的大小、SHA-256、首裝 ZIP 內每個檔案及[下載清單](../downloads/SHA256SUMS.txt)。公開版的韌體為 `DM40WD23.BIN`，共 634,880 位元組。

## 一般 CSV 記錄

三款機型各從萬用表下滑啟動記錄，確認角色和 REC 紅點仍可見。測試切到趨勢圖，模擬寫入期間再點一下，同時把讀值由 2.5000 V 改成 3.5000 V。寫入完成後核對顯示是否回到三欄統計及最新讀值，再下滑停止。每組檢查 3 次寫入、4 筆讀值、兩份 FAT 和檔案校驗碼。[查看 ARM 執行紀錄](checks/wd23-check-csv.log)

韌體會在記錄占用共用緩衝區時暫緩重畫畫面，連續點兩次會互相抵消。高速記錄、功率、詳細頁及需要專用畫面的警告仍有各自的顯示邏輯。

| 項目 | 可重現的檢查 |
| --- | --- |
| 韌體與記憶體 | [連結、堆疊](checks/wd23checks.log) · [ELF](checks/wd23-elf.log) |
| 開機 | [18 組 ARM 啟動](checks/wd23-check-boot.log) · [12 組首裝](checks/wd23-check-first.log) |
| 介面 | [統計區點按與邊界](checks/wd23-check-tap.log) · [69 組按鍵](checks/wd23-check-keys.log) · [白龍](checks/wd23-check-gui.log)及[自訂主題](checks/wd23-check-skin.log)各 96 張畫面 |
| 匯入與更新 | [10 組語言請求](checks/wd23-check-lang.log) · [150 組虛擬 USB 素材傳送](checks/wd23-check-usb.log) · [WD21 與 WD23 雙向更新各 13 組](checks/wd23-compat.log) |
| 編輯器 | [桌機與手機](checks/wd23-pages.log) · [兩位角色、七鍵及三語](checks/wd23-meter.log) |
| 顯示傳輸量 | [測試紀錄](checks/wd23-check-perf.log) · [15 組讀值重播的對照表](checks/wd23-steady.csv) |

顯示測試對相同的 15 段讀值，比較 WD21、WD23 三欄統計和 WD23 趨勢圖的 LCD 傳輸量。每段模擬 10 秒，核對量程條像素與外部素材讀取次數。這些數據不含實際 CSV 快閃記憶體寫入時間，不能直接推算真機幀率或取樣速度。

[重現測試](DEVELOPMENT.md) · [安裝指南](FIRST-INSTALL.md) · [WD21 歷史驗證紀錄](https://github.com/mimimi6666/WaifuMeter/blob/0f7a00dfa9f003d7ed9fff7c5ef10a643fd1d3c7/guide/VERIFICATION.md)
