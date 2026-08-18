'use strict';
const crypto = require('crypto');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const config = require('../config');

/** 每個請求產生一次性 CSP nonce，讓內嵌 script 不必開放 unsafe-inline */
function cspNonce(req, res, next) {
  res.locals.nonce = crypto.randomBytes(16).toString('base64');
  next();
}

function helmetMiddleware() {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        'default-src': ["'self'"],
        'base-uri': ["'self'"],
        'script-src': ["'self'", (req, res) => `'nonce-${res.locals.nonce}'`],
        'script-src-attr': ["'none'"],
        'style-src': ["'self'", 'https://fonts.googleapis.com', (req, res) => `'nonce-${res.locals.nonce}'`],
        'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
        'img-src': ["'self'", 'data:', 'blob:'],
        'connect-src': ["'self'"],
        'form-action': ["'self'"],
        'frame-ancestors': ["'none'"],
        'frame-src': ["'none'"],
        'object-src': ["'none'"],
        'worker-src': ["'self'"],
        'manifest-src': ["'self'"],
        ...(config.session.secure ? { 'upgrade-insecure-requests': [] } : {}),
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hsts: config.session.secure ? { maxAge: 15552000, includeSubDomains: true } : false,
    frameguard: { action: 'deny' },
    noSniff: true,
    xssFilter: true,
  });
}

/** 阻擋 NoSQL injection 與 prototype pollution：拒絕含 $ / . 開頭的 key */
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function scrub(value, depth = 0) {
  if (depth > 8 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => scrub(v, depth + 1));
  const out = Object.create(null);
  for (const [k, v] of Object.entries(value)) {
    if (k.startsWith('$') || k.includes('.') || DANGEROUS_KEYS.has(k)) continue;
    out[k] = scrub(v, depth + 1);
  }
  return out;
}
function sanitizeInput(req, res, next) {
  if (req.body && typeof req.body === 'object') req.body = scrub(req.body);
  if (req.params && typeof req.params === 'object') req.params = scrub(req.params);
  if (req.query && typeof req.query === 'object') {
    const cleaned = scrub(req.query);
    Object.defineProperty(req, 'query', { value: cleaned, writable: true, configurable: true });
  }
  next();
}

/** 移除指紋、加上必要的隔離標頭 */
function hardenHeaders(req, res, next) {
  res.removeHeader('X-Powered-By');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=(), payment=(), usb=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  next();
}

const ipKey = (req) => req.ip || req.socket?.remoteAddress || 'unknown';

const publicLimiter = rateLimit({
  windowMs: 60 * 1000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: ipKey,
  message: { error: '請求過於頻繁，請稍後再試。' },
});

const formLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: ipKey,
  message: { error: '送出次數過多，請 10 分鐘後再試。' },
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: ipKey, skipSuccessfulRequests: true,
  message: { error: '登入嘗試過多，請稍後再試。' },
});

const adminLimiter = rateLimit({
  windowMs: 60 * 1000, limit: 200, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: ipKey,
});

/** 後台 IP 允許清單（.env 留空則不啟用） */
function adminIpAllowlist(req, res, next) {
  const allow = config.admin.ipAllowlist;
  if (!allow.length) return next();
  const ip = String(req.ip || '').replace(/^::ffff:/, '');
  if (allow.includes(ip) || allow.includes(req.ip)) return next();
  res.status(403).type('text/plain').send('403 Forbidden');
}

module.exports = {
  cspNonce, helmetMiddleware, sanitizeInput, hardenHeaders, adminIpAllowlist,
  publicLimiter, formLimiter, loginLimiter, adminLimiter,
};
