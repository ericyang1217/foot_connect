'use strict';
const { col } = require('../db/mongo');

/** 後台所有異動行為都留稽核軌跡（TTL 一年，見 ensureIndexes） */
async function audit(req, action, detail = {}) {
  try {
    await col('auditlogs').insertOne({
      at: new Date(),
      action,
      actorId: req.user ? String(req.user._id) : null,
      actorEmail: req.user?.email || detail.email || 'anonymous',
      ip: String(req.ip || '').replace(/^::ffff:/, ''),
      ua: String(req.get('user-agent') || '').slice(0, 200),
      path: req.originalUrl.slice(0, 200),
      detail,
    });
  } catch (err) {
    console.error('[audit] 寫入失敗', err.message);
  }
}

module.exports = { audit };
