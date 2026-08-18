'use strict';
const config = require('../config');
const { col } = require('../db/mongo');
const { ObjectId } = require('mongodb');

const ROLES = { viewer: 1, editor: 2, admin: 3 };

/** 從 session 還原使用者，同時檢查閒置逾時 / 絕對逾時 / 帳號狀態 */
async function loadUser(req, res, next) {
  res.locals.currentUser = null;
  const s = req.session;
  if (!s?.userId) return next();

  const now = Date.now();
  if (s.createdAt && now - s.createdAt > config.session.absoluteMs) return destroy(req, res, next, 'absolute');
  if (s.lastSeen && now - s.lastSeen > config.session.idleMs) return destroy(req, res, next, 'idle');

  let user;
  try {
    user = await col('users').findOne({ _id: new ObjectId(String(s.userId)) });
  } catch {
    return destroy(req, res, next, 'invalid');
  }
  if (!user || user.status !== 'active') return destroy(req, res, next, 'disabled');
  // 改密碼 / 強制登出後，舊 session 立即失效
  if (s.sessionVersion !== (user.sessionVersion || 0)) return destroy(req, res, next, 'revoked');

  s.lastSeen = now;
  req.user = user;
  res.locals.currentUser = {
    id: String(user._id), name: user.name, email: user.email, role: user.role, twoFactor: !!user.totpEnabled,
  };
  return next();
}

function destroy(req, res, next, reason) {
  req.session.destroy(() => {
    res.locals.currentUser = null;
    req.user = null;
    req.logoutReason = reason;
    next();
  });
}

function requireAuth(req, res, next) {
  if (req.user && req.session?.mfaPassed !== false) return next();
  if (req.path.startsWith('/api') || req.xhr) return res.status(401).json({ error: '請重新登入' });
  const reasons = { idle: '閒置逾時，請重新登入', absolute: '登入已逾期，請重新登入', revoked: '帳號憑證已更新，請重新登入', disabled: '帳號已停用' };
  const msg = reasons[req.logoutReason] || '';
  const nextUrl = encodeURIComponent(req.originalUrl);
  return res.redirect(`${config.admin.path}/login?next=${nextUrl}${msg ? `&m=${encodeURIComponent(msg)}` : ''}`);
}

function requireRole(minRole) {
  return (req, res, next) => {
    const level = ROLES[req.user?.role] || 0;
    if (level >= (ROLES[minRole] || 99)) return next();
    if (req.path.startsWith('/api') || req.xhr) return res.status(403).json({ error: '權限不足' });
    return res.status(403).render('admin/error', { title: '權限不足', status: 403, message: '你的帳號權限不足以執行此操作。', layout: false });
  };
}

module.exports = { loadUser, requireAuth, requireRole, ROLES };
