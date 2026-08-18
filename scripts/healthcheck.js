'use strict';
/** 快速檢查：資料庫連線、集合筆數、索引與必要環境變數。 */
const config = require('../src/config');
const { connect, col, getDb, close } = require('../src/db/mongo');

async function main() {
  console.log(`環境 ${config.env}｜Port ${config.port}｜DB ${config.mongo.db}`);
  await connect();
  console.log('✓ MongoDB 連線正常');

  const names = ['users', 'articles', 'categories', 'courses', 'checkitems', 'mednetwork', 'partners', 'messages', 'auditlogs', 'sessions'];
  const rows = [];
  for (const n of names) rows.push({ 集合: n, 筆數: await col(n).countDocuments() });
  console.table(rows);

  const admins = await col('users').countDocuments({ role: 'admin', status: 'active' });
  const twofa = await col('users').countDocuments({ totpEnabled: true });
  console.log(`管理者帳號 ${admins} 個，其中啟用 2FA 的帳號共 ${twofa} 個`);
  if (!admins) console.log('！尚未建立管理者帳號：node scripts/create-admin.js <email> <password>');
  if (admins && !twofa) console.log('！建議至少為一個管理者帳號啟用二階段驗證');

  if (/CHANGE_ME|dev-only-insecure/.test(config.session.secret)) console.log('！SESSION_SECRET 仍是預設值，正式環境務必更換');
  if (config.isProd && !config.session.secure) console.log('！正式環境建議走 HTTPS 並將 COOKIE_SECURE 設為 true');
  if (!config.admin.ipAllowlist.length) console.log('· 後台未設定 IP 允許清單（ADMIN_IP_ALLOWLIST），若後台只由固定地點使用，建議設定');

  await close();
}
main().catch((e) => { console.error('✗', e.message); process.exit(1); });
