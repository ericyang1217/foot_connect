'use strict';
const config = require('../config');

function notFound(req, res) {
  if (req.path.startsWith('/api')) return res.status(404).json({ error: '找不到資源' });
  return res.status(404).render('site/error', {
    page: 'error', title: '找不到頁面', status: 404,
    message: '你要找的頁面不存在，或已經被移動了。',
  });
}

function errorHandler(err, req, res, next) {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error('[error]', err.stack || err.message);
  else console.warn('[warn]', status, err.message);

  // 回應已經送出時不能再 render，交給 Express 收尾避免二次錯誤
  if (res.headersSent) return next(err);

  const message = status < 500 ? err.message : '伺服器發生問題，我們已記錄這個錯誤。';
  if (req.wantsJson || req.path.startsWith('/api') || req.get('x-requested-with') === 'XMLHttpRequest') {
    return res.status(status).json({ error: message, ...(config.isProd ? {} : { stack: err.stack }) });
  }
  return res.status(status).render('site/error', {
    page: 'error', title: status >= 500 ? '系統錯誤' : '無法處理', status, message,
  });
}

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = { notFound, errorHandler, asyncHandler };
