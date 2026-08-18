'use strict';
const { plain } = require('./sanitize');

class ValidationError extends Error {
  constructor(fields) {
    super('輸入資料有誤');
    this.status = 400;
    this.fields = fields;
  }
}

const RE = {
  email: /^[^\s@]{1,64}@[^\s@]{1,190}\.[A-Za-z]{2,20}$/,
  phone: /^[0-9+\-() ]{7,20}$/,
  slug: /^[\p{Letter}\p{Number}-]{1,120}$/u,
  objectId: /^[a-f0-9]{24}$/i,
};

/**
 * schema 例：{ name: { required: true, max: 40 }, email: { required: true, type: 'email' } }
 * 回傳已清洗的物件，失敗丟 ValidationError
 */
function check(body, schema) {
  const out = {};
  const errors = {};
  for (const [key, rule] of Object.entries(schema)) {
    const raw = body?.[key];
    let value = rule.html ? String(raw ?? '') : plain(raw, rule.max || 500);

    if (rule.type === 'array') {
      const arr = Array.isArray(raw) ? raw : String(raw ?? '').split(',');
      out[key] = arr.map((v) => plain(v, rule.max || 60)).filter(Boolean).slice(0, rule.maxItems || 20);
      continue;
    }
    if (rule.type === 'bool') { out[key] = raw === true || raw === 'true' || raw === 'on' || raw === '1'; continue; }
    if (rule.type === 'int') {
      const n = parseInt(raw, 10);
      out[key] = Number.isFinite(n) ? Math.min(rule.maxValue ?? 1e9, Math.max(rule.minValue ?? -1e9, n)) : (rule.default ?? 0);
      continue;
    }

    if (!value) {
      if (rule.required) errors[key] = rule.label ? `請填寫${rule.label}` : '此欄位必填';
      else out[key] = rule.default ?? '';
      continue;
    }
    if (rule.min && value.length < rule.min) errors[key] = `${rule.label || '此欄位'}至少 ${rule.min} 個字`;
    if (rule.type && RE[rule.type] && !RE[rule.type].test(value)) errors[key] = `${rule.label || '此欄位'}格式不正確`;
    if (rule.enum && !rule.enum.includes(value)) errors[key] = `${rule.label || '此欄位'}選項不正確`;
    if (rule.html) value = String(raw).slice(0, rule.max || 120000);
    out[key] = value;
  }
  if (Object.keys(errors).length) throw new ValidationError(errors);
  return out;
}

const isObjectId = (v) => RE.objectId.test(String(v || ''));

module.exports = { check, ValidationError, isObjectId, RE };
