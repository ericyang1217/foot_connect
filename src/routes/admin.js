'use strict';
const path = require('path');
const fs = require('fs/promises');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { ObjectId } = require('mongodb');

const config = require('../config');
const { col } = require('../db/mongo');
const { asyncHandler } = require('../middleware/errors');
const { verifyCsrf } = require('../middleware/csrf');
const { loginLimiter } = require('../middleware/security');
const { requireAuth, requireRole } = require('../middleware/auth');
const { audit } = require('../middleware/audit');
const password = require('../lib/password');
const totp = require('../lib/totp');
const { sanitizeHtml, plain } = require('../lib/sanitize');
const { uniqueSlug } = require('../lib/slug');
const { isObjectId } = require('../lib/validate');
const { RESOURCES } = require('./admin-resources');

const router = express.Router();
const A = config.admin.path;

/* ─────────────────────────────────────────────────────────
   共用
   ───────────────────────────────────────────────────────── */
router.use((req, res, next) => {
  res.locals.layout = 'admin';
  res.locals.resources = Object.entries(RESOURCES).map(([key, r]) => ({ key, label: r.label, icon: r.icon }));
  res.locals.flash = null;
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  next();
});

const oid = (v) => new ObjectId(String(v));
const now = () => new Date();

/* ─────────────────────────────────────────────────────────
   登入 / 登出 / 二階段驗證
   ───────────────────────────────────────────────────────── */
const attemptKey = (email, ip) => `${String(email).toLowerCase()}|${ip}`;

async function getAttempt(key) {
  return col('loginattempts').findOne({ key });
}

async function bumpAttempt(key) {
  const doc = await col('loginattempts').findOneAndUpdate(
    { key },
    { $inc: { count: 1 }, $set: { updatedAt: now() } },
    { upsert: true, returnDocument: 'after' },
  );
  const rec = doc?.value || doc;
  if (rec && rec.count >= config.admin.maxAttempts) {
    await col('loginattempts').updateOne({ key }, { $set: { lockedUntil: new Date(Date.now() + config.admin.lockMs) } });
  }
  return rec;
}

const clearAttempt = (key) => col('loginattempts').deleteOne({ key });

router.get('/login', asyncHandler(async (req, res) => {
  if (req.user) return res.redirect(A);
  const hasUsers = await col('users').countDocuments({}, { limit: 1 });
  return res.render('admin/login', {
    layout: false,
    title: '後台登入',
    notice: typeof req.query.m === 'string' ? plain(req.query.m, 120) : '',
    next: typeof req.query.next === 'string' ? req.query.next.slice(0, 200) : '',
    error: '',
    email: '',
    needsSetup: hasUsers === 0,
  });
}));

router.post('/login', loginLimiter, verifyCsrf, asyncHandler(async (req, res) => {
  const email = plain(req.body.email, 120).toLowerCase();
  const pw = String(req.body.password || '');
  const nextUrl = typeof req.body.next === 'string' && req.body.next.startsWith(A) ? req.body.next : A;
  const ip = String(req.ip || '').replace(/^::ffff:/, '');
  const key = attemptKey(email, ip);

  const fail = async (msg, reason) => {
    await bumpAttempt(key);
    await audit(req, 'login.failed', { email, reason });
    // 固定回應時間，避免以回應速度推測帳號是否存在
    await new Promise((r) => setTimeout(r, 350));
    return res.status(401).render('admin/login', {
      layout: false, title: '後台登入', error: msg, notice: '', next: nextUrl, email, needsSetup: false,
    });
  };

  const attempt = await getAttempt(key);
  if (attempt?.lockedUntil && attempt.lockedUntil > new Date()) {
    const mins = Math.ceil((attempt.lockedUntil - Date.now()) / 60000);
    await audit(req, 'login.locked', { email });
    return res.status(429).render('admin/login', {
      layout: false, title: '後台登入', error: `帳號暫時鎖定，請於 ${mins} 分鐘後再試。`, notice: '', next: nextUrl, email, needsSetup: false,
    });
  }

  const user = await col('users').findOne({ email });
  if (!user) return fail('帳號或密碼不正確。', 'no-user');
  if (user.status !== 'active') return fail('此帳號已停用，請聯絡管理者。', 'disabled');

  const ok = await password.verify(pw, user.passwordHash);
  if (!ok) return fail('帳號或密碼不正確。', 'bad-password');

  await clearAttempt(key);

  if (user.totpEnabled) {
    return req.session.regenerate((err) => {
      if (err) throw err;
      req.session.pendingUserId = String(user._id);
      req.session.pendingAt = Date.now();
      req.session.nextUrl = nextUrl;
      res.render('admin/twofactor', { layout: false, title: '二階段驗證', error: ''});
    });
  }

  return completeLogin(req, res, user, nextUrl);
}));

function completeLogin(req, res, user, nextUrl) {
  return req.session.regenerate(async (err) => {
    if (err) throw err;
    req.session.userId = String(user._id);
    req.session.sessionVersion = user.sessionVersion || 0;
    req.session.createdAt = Date.now();
    req.session.lastSeen = Date.now();
    req.session.mfaPassed = true;
    req.user = user;
    await col('users').updateOne({ _id: user._id }, { $set: { lastLoginAt: now(), lastLoginIp: String(req.ip || '') } });
    await audit(req, 'login.success', { email: user.email, twoFactor: !!user.totpEnabled });
    req.session.save(() => res.redirect(nextUrl || A));
  });
}

router.post('/login/2fa', loginLimiter, verifyCsrf, asyncHandler(async (req, res) => {
  const pendingId = req.session?.pendingUserId;
  const pendingAt = req.session?.pendingAt || 0;
  if (!pendingId || Date.now() - pendingAt > 5 * 60 * 1000) {
    return res.redirect(`${A}/login?m=${encodeURIComponent('驗證逾時，請重新登入')}`);
  }
  const user = await col('users').findOne({ _id: oid(pendingId) });
  if (!user || user.status !== 'active') return res.redirect(`${A}/login`);

  const code = plain(req.body.code, 10);
  const okCode = user.totpSecret && totp.verify(user.totpSecret, code);
  const okBackup = !okCode && Array.isArray(user.backupCodes)
    && (await matchBackupCode(user, code));

  if (!okCode && !okBackup) {
    await bumpAttempt(attemptKey(user.email, String(req.ip || '')));
    await audit(req, 'login.2fa_failed', { email: user.email });
    return res.status(401).render('admin/twofactor', {
      layout: false, title: '二階段驗證', error: '驗證碼不正確或已過期。', 
    });
  }

  const nextUrl = req.session.nextUrl || A;
  return completeLogin(req, res, user, nextUrl);
}));

async function matchBackupCode(user, code) {
  const clean = String(code || '').replace(/\s|-/g, '').toUpperCase();
  if (clean.length < 8) return false;
  for (const hash of user.backupCodes) {
    const [salt, digest] = String(hash).split(':');
    if (!salt || !digest) continue;
    const test = crypto.createHash('sha256').update(salt + clean).digest('hex');
    if (crypto.timingSafeEqual(Buffer.from(test), Buffer.from(digest))) {
      await col('users').updateOne({ _id: user._id }, { $pull: { backupCodes: hash } });
      return true;
    }
  }
  return false;
}

router.post('/logout', verifyCsrf, asyncHandler(async (req, res) => {
  if (req.user) await audit(req, 'logout', {});
  req.session.destroy(() => res.redirect(`${A}/login`));
}));

/* ─── 首次安裝：沒有任何使用者時允許建立第一位管理者 ─── */
router.post('/setup', loginLimiter, verifyCsrf, asyncHandler(async (req, res) => {
  const count = await col('users').countDocuments({}, { limit: 1 });
  if (count > 0) return res.status(403).send('已完成初始化');
  const email = plain(req.body.email, 120).toLowerCase();
  const name = plain(req.body.name, 40) || '系統管理者';
  const pw = String(req.body.password || '');
  const strength = password.strength(pw);
  if (!/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(email) || !strength.ok) {
    return res.status(400).render('admin/login', {
      layout: false, title: '後台登入', needsSetup: true, notice: '', next: '', email,
      error: strength.ok ? 'Email 格式不正確' : `密碼強度不足：${strength.problems.join('、')}`,
    });
  }
  const doc = {
    email, name, role: 'admin', status: 'active',
    passwordHash: await password.hash(pw),
    sessionVersion: 0, totpEnabled: false, createdAt: now(), passwordChangedAt: now(),
  };
  const r = await col('users').insertOne(doc);
  await audit(req, 'user.setup', { email });
  return completeLogin(req, res, { ...doc, _id: r.insertedId }, A);
}));

/* ─────────────────────────────────────────────────────────
   以下皆需登入
   ───────────────────────────────────────────────────────── */
router.use(requireAuth);

router.get('/', asyncHandler(async (req, res) => {
  const [articles, drafts, leads, newLeads, messages, newMessages, topArticles, recentAudit] = await Promise.all([
    col('articles').countDocuments({ status: 'published' }),
    col('articles').countDocuments({ status: 'draft' }),
    col('partners').countDocuments(),
    col('partners').countDocuments({ status: 'new' }),
    col('messages').countDocuments(),
    col('messages').countDocuments({ status: 'new' }),
    col('articles').find({ status: 'published' }, { projection: { title: 1, views: 1, slug: 1 }, sort: { views: -1 }, limit: 5 }).toArray(),
    col('auditlogs').find({}, { sort: { at: -1 }, limit: 8 }).toArray(),
  ]);

  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const checkStats = await col('checkstats').aggregate([
    { $match: { at: { $gte: since } } },
    { $group: { _id: '$level', n: { $sum: 1 } } },
  ]).toArray();

  res.render('admin/dashboard', {
    title: '總覽',
    stats: { articles, drafts, leads, newLeads, messages, newMessages },
    topArticles, recentAudit,
    checkStats: ['red', 'amber', 'green'].map((l) => ({ level: l, n: checkStats.find((s) => s._id === l)?.n || 0 })),
  });
}));

/* ─────────────────────────────────────────────────────────
   通用資源 CRUD
   ───────────────────────────────────────────────────────── */
function resourceOr404(req, res, next) {
  const def = RESOURCES[req.params.resource];
  if (!def) return next();
  req.resDef = def;
  req.resKey = req.params.resource;
  return next();
}

async function loadOptions(def) {
  const out = {};
  for (const f of def.fields) {
    if (f.optionsFrom) {
      const rows = await col(f.optionsFrom.collection).find({}).sort({ order: 1 }).toArray();
      out[f.f] = rows.map((r) => ({ value: r[f.optionsFrom.value], label: r[f.optionsFrom.label] }));
    } else if (f.options) {
      out[f.f] = f.options;
    }
  }
  return out;
}

/** 依 schema 把表單資料轉為安全的文件 */
function buildDoc(def, body) {
  const doc = {};
  const errors = {};
  for (const f of def.fields) {
    const raw = body[f.f];
    switch (f.type) {
      case 'number': {
        const n = parseInt(raw, 10);
        doc[f.f] = Number.isFinite(n) ? Math.min(f.max ?? 1e9, Math.max(f.min ?? 0, n)) : (f.default ?? 0);
        break;
      }
      case 'bool':
        doc[f.f] = raw === 'on' || raw === 'true' || raw === true;
        break;
      case 'tags':
        doc[f.f] = String(raw || '').split(/[,，\n]/).map((s) => plain(s, f.max || 40)).filter(Boolean).slice(0, f.maxItems || 10);
        break;
      case 'lines':
        doc[f.f] = String(raw || '').split('\n').map((s) => plain(s, f.max || 120)).filter(Boolean).slice(0, f.maxItems || 30);
        break;
      case 'html':
        doc[f.f] = sanitizeHtml(String(raw || '').slice(0, f.max || 120000));
        if (f.required && !doc[f.f].trim()) errors[f.f] = `請填寫${f.label}`;
        break;
      case 'date':
        doc[f.f] = raw ? new Date(raw) : null;
        if (doc[f.f] && Number.isNaN(doc[f.f].getTime())) doc[f.f] = null;
        break;
      case 'select': {
        const value = plain(raw, 80);
        doc[f.f] = value || f.default || '';
        if (f.required && !doc[f.f]) errors[f.f] = `請選擇${f.label}`;
        break;
      }
      default: {
        const value = plain(raw, f.max || 300);
        doc[f.f] = value || f.default || '';
        if (f.required && !value) errors[f.f] = `請填寫${f.label}`;
      }
    }
  }
  return { doc, errors };
}

router.get('/r/:resource', resourceOr404, asyncHandler(async (req, res) => {
  const def = req.resDef;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const size = 20;
  const q = plain(req.query.q, 60);
  const filter = {};
  if (q && def.search?.length) {
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = def.search.map((f) => ({ [f]: re }));
  }
  const [rows, total] = await Promise.all([
    col(req.resKey).find(filter, { projection: { body: 0 }, sort: def.sort, skip: (page - 1) * size, limit: size }).toArray(),
    col(req.resKey).countDocuments(filter),
  ]);
  const lookups = {};
  for (const c of def.columns) {
    if (c.lookup) {
      const rowsL = await col(c.lookup).find({}).toArray();
      lookups[c.f] = Object.fromEntries(rowsL.map((r) => [r.slug, r.name]));
    }
  }
  res.render('admin/resource-list', {
    title: def.label, def, resource: req.resKey, rows, total, page,
    pages: Math.max(1, Math.ceil(total / size)), q, lookups,
  });
}));

router.get('/r/:resource/new', resourceOr404, requireRole('editor'), asyncHandler(async (req, res) => {
  res.render('admin/resource-form', {
    title: `新增${req.resDef.single}`, def: req.resDef, resource: req.resKey,
    row: {}, options: await loadOptions(req.resDef), errors: {}, isNew: true,
  });
}));

router.get('/r/:resource/:id', resourceOr404, requireRole('editor'), asyncHandler(async (req, res, next) => {
  if (!isObjectId(req.params.id)) return next();
  const row = await col(req.resKey).findOne({ _id: oid(req.params.id) });
  if (!row) return next();
  return res.render('admin/resource-form', {
    title: `編輯${req.resDef.single}`, def: req.resDef, resource: req.resKey,
    row, options: await loadOptions(req.resDef), errors: {}, isNew: false,
  });
}));

router.post('/r/:resource/:id?', resourceOr404, requireRole('editor'), verifyCsrf, asyncHandler(async (req, res, next) => {
  const def = req.resDef;
  const id = req.params.id;
  if (id && !isObjectId(id)) return next();

  const { doc, errors } = buildDoc(def, req.body);
  if (Object.keys(errors).length) {
    return res.status(400).render('admin/resource-form', {
      title: id ? `編輯${def.single}` : `新增${def.single}`, def, resource: req.resKey,
      row: { ...doc, _id: id }, options: await loadOptions(def), errors, isNew: !id,
    });
  }

  if (def.slugFrom) {
    const desired = doc.slug || doc[def.slugFrom];
    doc.slug = await uniqueSlug(col(req.resKey), desired, id ? oid(id) : null);
  }
  if (Object.hasOwn(doc, 'publishedAt') && doc.status === 'published' && !doc.publishedAt) doc.publishedAt = now();

  doc.updatedAt = now();
  doc.updatedBy = req.user.email;

  if (id) {
    await col(req.resKey).updateOne({ _id: oid(id) }, { $set: doc });
    await audit(req, `${req.resKey}.update`, { id, title: doc.title || doc.name || doc.label });
  } else {
    doc.createdAt = now();
    const r = await col(req.resKey).insertOne(doc);
    await audit(req, `${req.resKey}.create`, { id: String(r.insertedId), title: doc.title || doc.name || doc.label });
  }
  return res.redirect(`${A}/r/${req.resKey}`);
}));

router.post('/r/:resource/:id/delete', resourceOr404, requireRole('admin'), verifyCsrf, asyncHandler(async (req, res, next) => {
  if (!isObjectId(req.params.id)) return next();
  const row = await col(req.resKey).findOne({ _id: oid(req.params.id) });
  await col(req.resKey).deleteOne({ _id: oid(req.params.id) });
  await audit(req, `${req.resKey}.delete`, { id: req.params.id, title: row?.title || row?.name || row?.label });
  return res.redirect(`${A}/r/${req.resKey}`);
}));

/* ─────────────────────────────────────────────────────────
   合作申請 / 聯絡訊息
   ───────────────────────────────────────────────────────── */
const INBOX = {
  partners: { collection: 'partners', label: '合作申請', view: 'admin/leads' },
  messages: { collection: 'messages', label: '聯絡訊息', view: 'admin/messages' },
};

router.get('/inbox/:kind', asyncHandler(async (req, res, next) => {
  const def = INBOX[req.params.kind];
  if (!def) return next();
  const status = ['new', 'contacted', 'closed'].includes(req.query.status) ? req.query.status : '';
  const filter = status ? { status } : {};
  const rows = await col(def.collection).find(filter).sort({ createdAt: -1 }).limit(200).toArray();
  const counts = await col(def.collection).aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]).toArray();
  return res.render(def.view, {
    title: def.label, rows, status, kind: req.params.kind,
    counts: Object.fromEntries(counts.map((c) => [c._id, c.n])),
  });
}));

router.post('/inbox/:kind/:id/status', verifyCsrf, requireRole('editor'), asyncHandler(async (req, res, next) => {
  const def = INBOX[req.params.kind];
  if (!def || !isObjectId(req.params.id)) return next();
  const status = ['new', 'contacted', 'closed'].includes(req.body.status) ? req.body.status : 'new';
  await col(def.collection).updateOne({ _id: oid(req.params.id) }, {
    $set: { status, handledBy: req.user.email, handledAt: now(), note: plain(req.body.note, 500) },
  });
  await audit(req, `${req.params.kind}.status`, { id: req.params.id, status });
  return res.redirect(`${A}/inbox/${req.params.kind}`);
}));

router.get('/inbox/partners/export.csv', requireRole('admin'), asyncHandler(async (req, res) => {
  const rows = await col('partners').find({}).sort({ createdAt: -1 }).limit(5000).toArray();
  const cols = ['createdAt', 'company', 'contact', 'email', 'phone', 'industry', 'scale', 'status', 'message'];
  // 防止 CSV 公式注入
  const cell = (v) => {
    let s = v instanceof Date ? v.toISOString() : String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n');
  await audit(req, 'partners.export', { count: rows.length });
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="partners.csv"');
  res.send('﻿' + csv);
}));

/* ─────────────────────────────────────────────────────────
   使用者管理（僅 admin）
   ───────────────────────────────────────────────────────── */
router.get('/users', requireRole('admin'), asyncHandler(async (req, res) => {
  const rows = await col('users').find({}, {
    projection: { passwordHash: 0, totpSecret: 0, backupCodes: 0 }, sort: { createdAt: 1 },
  }).toArray();
  res.render('admin/users', { title: '使用者管理', rows, error: '', created: null });
}));

router.post('/users', requireRole('admin'), verifyCsrf, asyncHandler(async (req, res) => {
  const email = plain(req.body.email, 120).toLowerCase();
  const name = plain(req.body.name, 40);
  const role = ['viewer', 'editor', 'admin'].includes(req.body.role) ? req.body.role : 'viewer';
  const pw = String(req.body.password || '');

  const rows = await col('users').find({}, { projection: { passwordHash: 0, totpSecret: 0, backupCodes: 0 }, sort: { createdAt: 1 } }).toArray();
  const bail = (error) => res.status(400).render('admin/users', { title: '使用者管理', rows, error, created: null });

  if (!/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(email)) return bail('Email 格式不正確');
  if (!name) return bail('請填寫姓名');
  const st = password.strength(pw);
  if (!st.ok) return bail(`密碼強度不足：${st.problems.join('、')}`);
  if (await col('users').findOne({ email })) return bail('這個 Email 已經被使用');

  await col('users').insertOne({
    email, name, role, status: 'active',
    passwordHash: await password.hash(pw),
    sessionVersion: 0, totpEnabled: false, createdAt: now(), passwordChangedAt: now(), createdBy: req.user.email,
  });
  await audit(req, 'user.create', { email, role });
  return res.redirect(`${A}/users`);
}));

router.post('/users/:id/:action', requireRole('admin'), verifyCsrf, asyncHandler(async (req, res, next) => {
  if (!isObjectId(req.params.id)) return next();
  const target = await col('users').findOne({ _id: oid(req.params.id) });
  if (!target) return next();
  const isSelf = String(target._id) === String(req.user._id);

  switch (req.params.action) {
    case 'disable': {
      if (isSelf) break; // 不允許停用自己
      await col('users').updateOne({ _id: target._id }, { $set: { status: 'disabled' }, $inc: { sessionVersion: 1 } });
      await audit(req, 'user.disable', { email: target.email });
      break;
    }
    case 'enable': {
      await col('users').updateOne({ _id: target._id }, { $set: { status: 'active' } });
      await audit(req, 'user.enable', { email: target.email });
      break;
    }
    case 'role': {
      if (isSelf) break; // 不允許改自己的角色
      const role = ['viewer', 'editor', 'admin'].includes(req.body.role) ? req.body.role : target.role;
      await col('users').updateOne({ _id: target._id }, { $set: { role } });
      await audit(req, 'user.role', { email: target.email, role });
      break;
    }
    case 'revoke': {
      await col('users').updateOne({ _id: target._id }, { $inc: { sessionVersion: 1 } });
      await audit(req, 'user.revoke_sessions', { email: target.email });
      break;
    }
    case 'reset2fa': {
      await col('users').updateOne({ _id: target._id }, {
        $set: { totpEnabled: false }, $unset: { totpSecret: '', backupCodes: '' }, $inc: { sessionVersion: 1 },
      });
      await audit(req, 'user.reset_2fa', { email: target.email });
      break;
    }
    case 'delete': {
      if (isSelf) break;
      const admins = await col('users').countDocuments({ role: 'admin', status: 'active' });
      if (target.role === 'admin' && admins <= 1) break; // 保留至少一位管理者
      await col('users').deleteOne({ _id: target._id });
      await audit(req, 'user.delete', { email: target.email });
      break;
    }
    default:
      return next();
  }
  return res.redirect(`${A}/users`);
}));

/* ─────────────────────────────────────────────────────────
   我的帳號：改密碼、二階段驗證
   ───────────────────────────────────────────────────────── */
router.get('/account', asyncHandler(async (req, res) => {
  res.render('admin/account', {
    title: '我的帳號', error: '', done: plain(req.query.done, 40),
    setup: null, backupCodes: null,
  });
}));

router.post('/account/password', verifyCsrf, asyncHandler(async (req, res) => {
  const current = String(req.body.current || '');
  const next1 = String(req.body.password || '');
  const confirm = String(req.body.confirm || '');
  const render = (error) => res.status(400).render('admin/account', { title: '我的帳號', error, done: '', setup: null, backupCodes: null });

  if (!(await password.verify(current, req.user.passwordHash))) {
    await audit(req, 'password.change_failed', {});
    return render('目前密碼不正確');
  }
  if (next1 !== confirm) return render('兩次輸入的新密碼不一致');
  const st = password.strength(next1);
  if (!st.ok) return render(`密碼強度不足：${st.problems.join('、')}`);
  if (await password.verify(next1, req.user.passwordHash)) return render('新密碼不可與目前密碼相同');

  await col('users').updateOne({ _id: req.user._id }, {
    $set: { passwordHash: await password.hash(next1), passwordChangedAt: now() },
    $inc: { sessionVersion: 1 },
  });
  await audit(req, 'password.change', {});
  return req.session.destroy(() => res.redirect(`${A}/login?m=${encodeURIComponent('密碼已更新，請重新登入')}`));
}));

router.post('/account/2fa/start', verifyCsrf, asyncHandler(async (req, res) => {
  const secret = totp.generateSecret();
  req.session.totpSetup = secret;
  res.render('admin/account', {
    title: '我的帳號', error: '', done: '',
    setup: { secret, url: totp.otpauthUrl(secret, req.user.email) },
    backupCodes: null,
  });
}));

router.post('/account/2fa/enable', verifyCsrf, asyncHandler(async (req, res) => {
  const secret = req.session.totpSetup;
  const code = plain(req.body.code, 10);
  if (!secret || !totp.verify(secret, code)) {
    return res.status(400).render('admin/account', {
      title: '我的帳號', error: '驗證碼不正確，請確認手機時間是否同步後再試一次。', done: '',
      setup: secret ? { secret, url: totp.otpauthUrl(secret, req.user.email) } : null, backupCodes: null,
    });
  }
  const codes = Array.from({ length: 8 }, () => crypto.randomBytes(5).toString('hex').toUpperCase());
  const hashed = codes.map((c) => {
    const salt = crypto.randomBytes(8).toString('hex');
    return `${salt}:${crypto.createHash('sha256').update(salt + c).digest('hex')}`;
  });
  await col('users').updateOne({ _id: req.user._id }, {
    $set: { totpEnabled: true, totpSecret: secret, backupCodes: hashed, totpEnabledAt: now() },
  });
  delete req.session.totpSetup;
  await audit(req, '2fa.enable', {});
  return res.render('admin/account', { title: '我的帳號', error: '', done: '2fa', setup: null, backupCodes: codes });
}));

router.post('/account/2fa/disable', verifyCsrf, asyncHandler(async (req, res) => {
  const pw = String(req.body.password || '');
  if (!(await password.verify(pw, req.user.passwordHash))) {
    return res.status(400).render('admin/account', { title: '我的帳號', error: '密碼不正確', done: '', setup: null, backupCodes: null });
  }
  await col('users').updateOne({ _id: req.user._id }, {
    $set: { totpEnabled: false }, $unset: { totpSecret: '', backupCodes: '' },
  });
  await audit(req, '2fa.disable', {});
  return res.redirect(`${A}/account?done=2fa-off`);
}));

/* ─────────────────────────────────────────────────────────
   稽核日誌
   ───────────────────────────────────────────────────────── */
router.get('/audit', requireRole('admin'), asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const size = 50;
  const q = plain(req.query.q, 60);
  const filter = q ? { $or: [{ action: new RegExp(q, 'i') }, { actorEmail: new RegExp(q, 'i') }] } : {};
  const [rows, total] = await Promise.all([
    col('auditlogs').find(filter).sort({ at: -1 }).skip((page - 1) * size).limit(size).toArray(),
    col('auditlogs').countDocuments(filter),
  ]);
  res.render('admin/audit', { title: '稽核日誌', rows, total, page, pages: Math.max(1, Math.ceil(total / size)), q });
}));

/* ─────────────────────────────────────────────────────────
   圖片上傳（記憶體暫存 + 檔頭驗證 + 隨機檔名）
   ───────────────────────────────────────────────────────── */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.upload.maxBytes, files: 1, fields: 6 },
  fileFilter: (req, file, cb) => {
    if (!config.upload.allowed.includes(file.mimetype)) return cb(new Error('僅接受 JPG / PNG / WebP / AVIF 圖片'));
    return cb(null, true);
  },
});

const MAGIC = [
  { ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'png', test: (b) => b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: 'webp', test: (b) => b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP' },
  { ext: 'avif', test: (b) => b.slice(4, 8).toString() === 'ftyp' && b.slice(8, 12).toString().includes('av') },
];

// 這條路線一律回 JSON（前端以 fetch 呼叫），錯誤也不要吐 HTML
router.use('/upload', (req, res, next) => { req.wantsJson = true; next(); });

const uploadOne = (req, res, next) => upload.single('image')(req, res, (err) => {
  if (!err) return next();
  const known = { LIMIT_FILE_SIZE: `檔案超過 ${Math.round(config.upload.maxBytes / 1048576)} MB 上限`, LIMIT_FILE_COUNT: '一次只能上傳一個檔案' };
  const e = new Error(known[err.code] || err.message || '檔案不符合規定');
  e.status = 400;
  return next(e);
});

router.post('/upload', requireRole('editor'), verifyCsrf, uploadOne, asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: '沒有收到檔案' });
  const buf = req.file.buffer;
  const match = MAGIC.find((m) => m.test(buf));
  if (!match) return res.status(400).json({ error: '檔案內容不是有效的圖片' });

  const name = `${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(8).toString('hex')}.${match.ext}`;
  const dir = path.join(process.cwd(), config.upload.dir);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, name), buf);
  await audit(req, 'upload.image', { name, size: buf.length });
  return res.json({ url: `/static/uploads/${name}`, name, size: buf.length });
}));

module.exports = router;
