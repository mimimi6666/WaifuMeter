# 驗證範圍與重現方式

## 已發布檔案的核對

從專案根目錄執行 `python tools/package.py --check`。這會核對三個檔案的大小、SHA-256、封裝清單與 ZIP 每個項目的內容。若修改原始碼，先完成新版本的實作、建置與驗證，再調整版本和雜湊。

## 離線測試

WD21 首次公開發行。紀錄中的較早版本僅供開發測試，使用者可直接安裝首裝包。

| 項目 | 紀錄 |
| --- | --- |
| WD21 記憶體與堆疊 | [連結檢查](checks/wd21checks.log) · [ELF](checks/wd21-elf.log) |
| 12 組首次啟動，包含 A、B、C 各 4 種磁碟配置 | [first-install.log](checks/first-install.log) |
| 18 組開機及 10 組語言匯入 | [arm-results.log](checks/arm-results.log) · [lg-results.log](checks/lg-results.log) |
| 69 組 ARM 按鍵畫面 | [keys.log](checks/keys.log) |
| 150 組素材傳送及 WD20／21 雙向更新 | [素材](checks/wd21-upload.log) · [韌體](checks/wd21-compat.log) |
| 編輯器三語、主題及按鍵顏色 | [編輯器測試](checks/wd21-meter-test.log) |
| GitHub Pages 專案子路徑與行動裝置 | [本機 HTTP 測試](checks/pages.log) |

下圖是預置兩個固定 DAT、沒有任何舊設定及自訂主題的首次開機模擬。它未連接實體量測電路。

![WD21 首次啟動模擬](images/first-boot.png)

可依[開發指南](DEVELOPMENT.md)重新執行。模擬結果無法確認原廠 USB 一次複製多檔之後是否完整保留、實體電路的精度、量測保護或實際安裝過程。