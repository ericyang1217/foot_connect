# 甲醫聯 NAILMED LINK

足部健康專業協作平台 — 前台網站 + 後台管理系統。

> **法規定位**：本平台**並非醫療機構**，不提供診斷、治療或任何醫療行為，亦不為醫療廣告。
> 全站內容以健康教育、風險辨識教育、就醫指引與專業資源連結為核心；診斷與治療由依法設立之醫療機構及依法執業之醫事人員負責。
> 這條界線同時寫進了頁尾、免責聲明頁、醫療資源網頁與課程說明，修改文案時請一併維持。

---

## 快速開始

```bash
npm install
cp .env.example .env          # 首次安裝：複製後修改 SESSION_SECRET
npm run seed                  # 匯入分類、課程、檢視項目與 12 篇衛教文章
npm run create-admin -- your@email.com 'YourStrongPassw0rd!'
npm start                     # http://127.0.0.1:3311
```

| 指令 | 用途 |
|---|---|
| `npm start` | 啟動服務（port 3311） |
| `npm run dev` | 開發模式，檔案變更自動重啟 |
| `npm run seed` | 匯入／更新種子內容（可重複執行，採 upsert） |
| `npm run create-admin -- <email> <password> [姓名] [角色]` | 建立或重設後台帳號，角色 `admin`/`editor`/`viewer` |
| `npm run check` | 檢查資料庫連線、各集合筆數與安全設定 |

產生新的 `SESSION_SECRET`：

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

---

## 網站結構

**前台**

| 路徑 | 內容 |
|---|---|
| `/` | 首頁（HERO → 症狀訊號 → 自我檢視 → 五大事業 → 核心精神 → 百科 → 教育 → 合作） |
| `/check` | 足部狀況自我檢視（17 項風險辨識，紅／琥珀／綠三級建議） |
| `/encyclopedia` | 足部健康百科（分類、搜尋、分頁） |
| `/encyclopedia/:slug` | 單篇文章（含 Article 結構化資料） |
| `/about` | 品牌使命、願景、CARE→KNOW→STOP→REFER→MEDICAL、絕對不做什麼、責任防火牆 |
| `/academy` | ACADEMY LEVEL 1–5 課程系統 |
| `/link` | LINK 六步驟轉介流程與現場話術 |
| `/network` | MED NETWORK 醫療專業類別對照 |
| `/partners` | 合作申請表單 |
| `/contact` | 聯絡表單 |
| `/legal/disclaimer` `/legal/privacy` `/legal/terms` | 免責聲明／隱私權政策／使用條款 |
| `/sitemap.xml` `/robots.txt` `/healthz` | SEO 與健康檢查 |

**後台**（預設 `/admin`，可用 `ADMIN_PATH` 改路徑）

儀表板、百科文章、百科分類、課程、自我檢視項目、醫療資源網、合作申請、聯絡訊息、我的帳號、使用者管理、稽核日誌。

內容管理採單一 schema 驅動（`src/routes/admin-resources.js`）：在該檔加一個資源定義，列表、表單、驗證與清洗會自動生成。

---

## 資安設計

| 面向 | 做法 |
|---|---|
| 密碼 | Node 內建 scrypt（N=32768, r=8, p=1）＋ per-user salt，`timingSafeEqual` 比對；政策為 ≥12 碼且含大寫／小寫／數字／符號其中三類 |
| 二階段驗證 | RFC 6238 TOTP（自行實作，無第三方相依）＋ 8 組一次性備援碼（雜湊儲存，用過即刪） |
| 暴力破解 | 每 IP 每 15 分鐘 10 次失敗登入上限；同一帳號＋IP 連續 5 次失敗鎖定 15 分鐘；帳號存在與否回應時間一致 |
| Session | 存於 MongoDB 並**加密後才落地**；登入時 regenerate（防 session fixation）；閒置 30 分鐘＋絕對 8 小時逾時；改密碼／停用帳號會使所有舊 session 立即失效（`sessionVersion`） |
| Cookie | `HttpOnly` + `SameSite=Lax` + `Secure`（`COOKIE_SECURE=true` 時）+ 限定 path |
| CSRF | Session 綁定的一次性 token（所有寫入操作驗證）＋ Origin/Referer 同源檢查；token 延遲產生，匿名瀏覽不會建立 session |
| XSS | EJS 全域轉義；文章 HTML 以白名單清洗器處理（僅允許 p/h2-h4/ul/ol/li/strong/em/a/img/blockquote/table，移除所有事件屬性與 `javascript:` URL）；CSP 採 per-request nonce，`script-src-attr 'none'` 禁止 inline handler |
| NoSQL injection | 所有 body/query/params 遞迴過濾 `$` 開頭與含 `.` 的 key，並阻擋 `__proto__`/`constructor`/`prototype`（prototype pollution） |
| 上傳 | 記憶體暫存不落磁碟中繼；MIME + **檔頭 magic bytes 雙重驗證**；隨機檔名；3 MB 上限；只接受 JPG/PNG/WebP/AVIF |
| 權限 | 三級 RBAC — `viewer`（唯讀）／`editor`（內容與收件匣）／`admin`（含刪除、使用者、稽核）；不可停用或降級自己，且至少保留一位 admin |
| 稽核 | 登入成功／失敗／鎖定、2FA 啟用停用、所有內容異動、使用者操作、CSV 匯出皆留紀錄（IP、UA、時間），保存一年後自動刪除 |
| 標頭 | CSP、HSTS（HTTPS 時）、`X-Frame-Options: DENY`、`X-Content-Type-Options`、`Referrer-Policy`、`Permissions-Policy`、COOP/CORP，並移除 `X-Powered-By` |
| 其他 | 後台頁面 `Cache-Control: no-store` 與 `noindex`；`robots.txt` 排除後台；表單 honeypot 欄位；CSV 匯出防公式注入；request body 上限 256 KB；可選 `ADMIN_IP_ALLOWLIST` 限制後台來源 IP |

---

## 上線前檢查

1. `.env` 的 `NODE_ENV=production`、`SESSION_SECRET` 換成新的隨機值。
2. 走 HTTPS，並設 `COOKIE_SECURE=true`；若在 Nginx／Cloudflare 之後，設 `TRUST_PROXY=1`。
3. `ADMIN_PATH` 改成不易猜測的路徑，並視情況填 `ADMIN_IP_ALLOWLIST`。
4. 每個後台帳號都啟用二階段驗證（我的帳號 → 二階段驗證）。
5. MongoDB 啟用認證（目前 `D:\mongo\bin\mongod.cfg` 的 `security:` 仍為註解狀態），並把 `MONGO_URI` 換成帶帳密的連線字串。
6. 設定 `nailmedlink` 資料庫的定期備份。
7. `npm run check` 確認沒有紅字提醒。

---

## 目錄

```
server.js                 應用組裝與啟動
src/config/               環境設定與品牌常數
src/db/                   連線、索引、種子內容
src/lib/                  password / totp / sanitize / slug / validate
src/middleware/           security / csrf / auth / audit / errors
src/routes/               site（前台）· api（自我檢視）· admin（後台）
views/site/               前台樣板
views/admin/              後台樣板
views/partials/           共用片段（head / foot / mark / admin-head / admin-foot）
public/css|js|img         靜態資源
public/uploads/           後台上傳的圖片（不進版控）
scripts/                  create-admin · healthcheck
```

## 內容維護原則

新增衛教文章時，請維持以下寫法，才能守住品牌與法規界線：

- 用「可能」「常見的原因包含」描述，不下診斷。
- 每篇結尾都要有「什麼情況建議尋求醫療評估」清單。
- 不出現療效宣稱、不比較醫療機構、不推薦特定醫師或產品。
- 高風險族群（糖尿病、免疫低下、循環不良）一律建議更保守的處理。
