# dk-aktieskat 接手紀錄

## 基本資訊與分類（`R130` / `R127` / `R181`）

- **專案名稱**：`dk-aktieskat`（顯示名稱：`DK Aktieskat vs ASK 17%`／丹麥股票稅 vs ASK 17% 帳戶）
- **地區分類**：**(A) 類硬法規地區限定 App**，`data-region="DK"`（Denmark，Skattestyrelsen 2025–2026 股票稅規則）
- **版號狀態**：`v001 · Beta`（`version.js` 為 `v001`，頁首純文字 `v001 · Beta by TaiOne`）
- **介面語系**：Beta 期雙語 `['da', 'en']`，嚴格依首選語言判定，不支援語系一律回退 `en`；`#language` 已收進「？」彈窗頂端（`R127`）。摘 `Beta` 轉正式版前須補齊全 18 語系 UI。
- **發布狀態**：**已完成本機驗收與乾淨提交，待 GH 發布員統一建倉、推送、啟用 Pages 與投遞 `directory-queue`**（依 `R181` 嚴禁開發對話各自執行 `gh repo create`）。

## 驗收實證（2026-12-28）

- **自動化硬防線**：
  - `node tools/prepare-preview.mjs`：編製 `v001` 並重建 `offline.html`。
  - `node --test tools/verify.mjs`：**20 / 20 通過**（含 `LAW_META`、`Date.UTC()` `reviewDue` 檢查、2025/2026 級距與夫妻雙倍、ASK 超額拆分、`Lager` 累計稅額守恆、丹麥/英文數字解析、`da/en` 回退、18 語 `directory-names.json`、離線白名單與 SW 一致性）。
  - `node ../webapp-kit/tools/stability-lint.mjs dk-aktieskat --strict`：**0 error / 0 warn**。
  - `node ../webapp-kit/tools/stability-smoke.mjs dk-aktieskat`：**8 / 8 關通過**。
- **雙端實機截圖指標**（無頭 Edge CDP，`Browser.setDownloadBehavior: deny`）：
  - 桌機 `1280×800`：`scrollW=1265, innerW=1280, scrollH=832, shRatio=1.04, headerH=44`（無水平溢位，主輸入、結果、對比圖表與 Year 1/5/10 皆落於首屏內）。
  - 手機 `390×844`：`Compare` 分頁 `scrollW=390, scrollH=1021, shRatio=1.21, headerH=44`；`Breakdown` 分頁 `scrollW=390, scrollH=1205, shRatio=1.43, headerH=44`（頂列單行 44px，零截斷／零遮擋）。
- **獨立唯讀「評審團 2.1」最終評分**：**94 / 100**（第 1 輪 86 → 第 2 輪 88 → 修繕複驗 **94 / 100，零 P0 / 零 P1**；`R105` / `R110` / `R099` / `R053` / `R127` / `R130` / `R132` 全綠）。
  - 遺留 P2 備忘（不阻擋 Beta 出廠，轉正式版補 18 語時順手處理）：SVG / 預設群組靜態英文 `aria-label` 納入多語翻譯；桌機 `#disclaimerInline` 可再微壓 32px 進 800px 內。

## 公開清單 18 語系一句話自然簡介草稿（`R040`）

- `en`: Compare Denmark's 27%/42% share income tax against the 17% Aktiesparekonto (ASK) cap and multi-year returns offline.
- `zh-TW`: 離線比較丹麥股票所得稅（27%/42%，夫妻雙倍）與 Aktiesparekonto（ASK 17%）帳戶的多年稅後淨值差異。
- `zh-CN`: 离线比较丹麦股票所得税（27%/42%，夫妻双倍）与 Aktiesparekonto（ASK 17%）账户的多年税后净值差异。
- `ja`: デンマークの株式所得税（27%/42%・配偶者合算）と Aktiesparekonto（ASK 17%）の税引後リターンをオフライン比較。
- `ko`: 덴마크 주식소득세(27%/42%, 부부 합산 2배)와 Aktiesparekonto(ASK 17%) 계좌의 세후 수익을 오프라인으로 비교합니다.
- `es`: Compara sin conexión el impuesto danés sobre acciones (27%/42%) frente a la cuenta Aktiesparekonto (ASK 17%).
- `pt`: Compare offline o imposto dinamarquês sobre ações (27%/42%) com a conta Aktiesparekonto (ASK 17%).
- `fr`: Comparez hors ligne l'impôt danois sur les actions (27 % / 42 %) au compte Aktiesparekonto (ASK 17 %).
- `de`: Vergleicht offline die dänische Aktiensteuer (27 % / 42 %) mit dem Aktiesparekonto (ASK 17 % Lagerbesteuerung).
- `it`: Confronta offline l'imposta danese sulle azioni (27%/42%) con il conto Aktiesparekonto (ASK 17%).
- `ru`: Офлайн-сравнение датского налога на акции (27%/42%) и счёта Aktiesparekonto (ASK 17%).
- `tr`: Danimarka hisse vergisini (%27/%42) Aktiesparekonto (ASK %17) hesabıyla çevrimdışı karşılaştırın.
- `ar`: قارن دون إنترنت ضريبة الأسهم الدنماركية (27%/42%) مع حساب Aktiesparekonto (ASK 17%).
- `hi`: डेनमार्क के शेयर आयकर (27%/42%) और Aktiesparekonto (ASK 17%) खाते की कर-पश्चात तुलना ऑफ़लाइन करें।
- `bn`: ডেনমার্কের শেয়ার আয়কর (২৭%/৪২%) এবং Aktiesparekonto (ASK ১৭%) অ্যাকাউন্টের কর-পরবর্তী তুলনা অফলাইনে করুন।
- `id`: Bandingkan pajak saham Denmark (27%/42%) dengan akun Aktiesparekonto (ASK 17%) secara offline.
- `vi`: So sánh ngoại tuyến thuế thu nhập cổ phiếu Đan Mạch (27%/42%) với tài khoản Aktiesparekonto (ASK 17%).
- `th`: เปรียบเทียบภาษีหุ้นเดนมาร์ก (27%/42%) กับบัญชี Aktiesparekonto (ASK 17%) แบบออฟไลน์

## 待辦與後續維護提醒

- **待 GH 發布員執行**：建倉 `dk-aktieskat`、推送 `main`、啟用 GitHub Pages、線上頁面煙霧驗證與投遞 `directory-queue`。
- **法規年度巡檢**：`LAW_META.reviewDue = '2026-12-31'`；2027 年初應依 Skattestyrelsen 最新公告更新 2027 年 *progressionsgrænse* 與 *ASK indskudsloft*（未更新前畫面將自動顯示低調黃條並維持開放試算）。

## GitHub 發布紀錄（GH 發布員）
- **發布時間**：2026-12-27T20:02:08.555Z
- **GitHub 儲存庫**：https://github.com/peterkuo/dk-aktieskat（Public，分支 `main`）
- **Pages 來源**：`main` 根目錄（`/`）
- **正式網址**：https://peterkuo.github.io/dk-aktieskat/
- **發布版號**：v001
- **公關佇列**：已透過 `publish-app.mjs dk-aktieskat --sync --queue` 投遞至 `webApps` 待合批收錄。
