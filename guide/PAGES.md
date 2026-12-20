# GitHub Pages 發布方式

網頁已建好，入口是 `docs/index.html`。它內嵌編輯器和素材，只要靜態託管，不需要後端服務、自訂網域或存取權杖。自訂圖片由瀏覽器處理，作品下載到使用者的裝置，沒有雲端草稿。重新整理前應先匯出並保留原圖。

## 建立站台

1. 確認你可以公開散布收錄的程式、字圖及角色素材。倉庫只使用整理後的 WaifuMeter 專案，不要上傳儀器的 `INFO`、`DEBUG`、原始磁碟映像或個人備份。
2. 將專案的 `main` 分支推到 GitHub 倉庫。確認 `docs/index.html` 和 `docs/.nojekyll` 在同一層。
3. 在倉庫的 **Settings → Pages → Build and deployment**，將來源設為 **Deploy from a branch**。選 **main**、**/docs**，按 **Save**。自訂網域留空。
4. 等部署成功後點 **Visit site**，把該網址填到倉庫 About 的 Website。一般專案網址為 `https://帳號.github.io/WaifuMeter/`，若倉庫改名請替換最後一段。
5. 檢查桌面和手機的角色預覽，切換網頁和儀器語言，試下載 `WDLANG.DAT` 及匯出 `WDSKIN.DAT`。

## 更新

從專案根目錄執行 `node work/wd21-studio/build.cjs`。這會同時更新離線版和 `docs/index.html`。驗證後一起提交程式碼與打包好的網頁，GitHub Pages 會重新部署。使用 `python tools/package.py --check` 驗證首裝包。

封面、安裝流程和編輯器圖例不印版本號。單純升版時沿用現有插圖即可。改版面時才需裝好 Playwright 和 Chromium，從專案根目錄執行 `node tools/guide-art.cjs` 重新輸出圖檔。

若只想更新網站，不需發布韌體。[WD28 發行頁](https://github.com/mimimi6666/WaifuMeter/releases/tag/v0.4.1-wd28) 使用 `downloads/WaifuMeter-WD28-First-Install.zip`、`downloads/DM40WD28.BIN` 和 `downloads/SHA256SUMS.txt`。首裝包附安裝指南，修改指南或編輯器後請執行 `python tools/package.py`，再次核對雜湊並確認發行附件和倉庫內檔案一致。

[GitHub Pages 網址規則](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) · [發布來源設定](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
