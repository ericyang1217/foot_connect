'use strict';
/**
 * Session 綁定的同步器 token（Synchronizer Token Pattern）+ Origin 檢查。
 * token 以「延遲產生」方式提供：只有實際輸出表單的頁面才會呼叫 csrf()，
 * 匿名訪客瀏覽一般頁面時不會建立 session，避免 session 儲存體被灌爆。
 */
const crypto = require('crypto');

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

function issueToken(req) {
  if (!req.session) return '';
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('base64url');
  return req.session.csrfToken;
}

function csrfToken(req, res, next) {
  res.locals.csrf = () => issueToken(req);
  next();
}

function sameOrigin(req) {
  const origin = req.get('origin') || req.get('referer');
  if (!origin) return true; // 部分瀏覽器不送 Origin，交給 token 驗證把關
  try {
    return new URL(origin).host === req.get('host');
  } catch {
    return false;
  }
}

function verifyCsrf(req, res, next) {
  if (SAFE.has(req.method)) return next();
  if (!sameOrigin(req)) return reject(req, res, '來源網域不符');

  const sent = String(req.get('x-csrf-token') || req.body?._csrf || '');
  const expected = String(req.session?.csrfToken || '');
  const ok = expected && sent
    && sent.length === expected.length
    && crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(expected));
  if (!ok) return reject(req, res, 'CSRF token 無效或已過期');
  return next();
}

function reject(req, res, reason) {
  const wantsJson = req.wantsJson || req.path.startsWith('/api') || req.accepts(['html', 'json']) === 'json';
  if (wantsJson) return res.status(403).json({ error: `安全驗證失敗：${reason}` });
  return res.status(403).render('site/error', {
    page: 'error', title: '安全驗證失敗', status: 403,
    message: `${reason}。請重新整理頁面後再送出一次。`,
  });
}

module.exports = { csrfToken, verifyCsrf, issueToken };
