'use strict';
require('dotenv').config();
const crypto = require('crypto');

const int = (v, d) => (Number.isFinite(parseInt(v, 10)) ? parseInt(v, 10) : d);
const bool = (v, d = false) => (v == null ? d : /^(1|true|yes|on)$/i.test(String(v).trim()));
const list = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);

const env = process.env.NODE_ENV || 'development';
const isProd = env === 'production';

if (isProd && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) {
  throw new Error('[config] 正式環境必須設定長度 >= 32 的 SESSION_SECRET');
}
const sessionSecret = process.env.SESSION_SECRET || 'dev-only-insecure-secret-change-me';

module.exports = {
  env,
  isProd,
  port: int(process.env.PORT, 3311),
  host: process.env.HOST || '127.0.0.1',
  trustProxy: int(process.env.TRUST_PROXY, 0),

  mongo: {
    uri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017',
    db: process.env.MONGO_DB || 'nailmedlink',
  },

  session: {
    secret: sessionSecret,
    // session store 的加密金鑰：由 SESSION_SECRET 決定性衍生（重啟後仍相同），
    // 並補上大小寫/數字/符號以符合 kruptein 的複雜度檢查
    storeKey: `${crypto.createHash('sha256').update(`${sessionSecret}|store`).digest('base64')}#aA1`,
    cookieName: process.env.COOKIE_NAME || 'nml.sid',
    secure: bool(process.env.COOKIE_SECURE, isProd),
    idleMs: int(process.env.SESSION_IDLE_MINUTES, 30) * 60 * 1000,
    absoluteMs: int(process.env.SESSION_ABSOLUTE_HOURS, 8) * 60 * 60 * 1000,
  },

  admin: {
    path: process.env.ADMIN_PATH || '/admin',
    ipAllowlist: list(process.env.ADMIN_IP_ALLOWLIST),
    maxAttempts: int(process.env.LOGIN_MAX_ATTEMPTS, 5),
    lockMs: int(process.env.LOGIN_LOCK_MINUTES, 15) * 60 * 1000,
  },

  upload: {
    maxBytes: int(process.env.UPLOAD_MAX_MB, 3) * 1024 * 1024,
    dir: 'public/uploads',
    allowed: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'],
  },

  brand: {
    zh: '甲醫聯',
    en: 'NAILMED LINK',
    tagline: '看見足部問題，找到正確下一步。',
    positioning: '足部健康專業協作平台',
    email: 'contact@nailmedlink.tw',
  },
};
