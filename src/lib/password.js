'use strict';
/**
 * 密碼雜湊：Node 內建 scrypt（無原生相依，避免供應鏈與編譯風險）。
 * 格式：scrypt$N$r$p$saltHex$hashHex
 */
const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);

const PARAMS = { N: 2 ** 15, r: 8, p: 1, keylen: 64 };

async function hash(plain) {
  assertStrong(plain);
  const salt = crypto.randomBytes(16);
  const key = await scrypt(plain.normalize('NFKC'), salt, PARAMS.keylen, {
    N: PARAMS.N, r: PARAMS.r, p: PARAMS.p, maxmem: 256 * 1024 * 1024,
  });
  return ['scrypt', PARAMS.N, PARAMS.r, PARAMS.p, salt.toString('hex'), key.toString('hex')].join('$');
}

async function verify(plain, stored) {
  try {
    if (typeof stored !== 'string') return false;
    const [scheme, N, r, p, saltHex, hashHex] = stored.split('$');
    if (scheme !== 'scrypt') return false;
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(hashHex, 'hex');
    const key = await scrypt(String(plain).normalize('NFKC'), salt, expected.length, {
      N: Number(N), r: Number(r), p: Number(p), maxmem: 256 * 1024 * 1024,
    });
    return crypto.timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}

/** 密碼強度政策：>=12 碼，且至少包含大寫、小寫、數字、符號其中三類 */
function strength(plain) {
  const s = String(plain || '');
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(s)).length;
  const problems = [];
  if (s.length < 12) problems.push('長度至少 12 個字元');
  if (classes < 3) problems.push('需包含大寫、小寫、數字、符號其中至少三類');
  if (/^(.)\1+$/.test(s)) problems.push('不可為單一重複字元');
  if (/^(123456|password|qwerty|admin|11111111)/i.test(s)) problems.push('不可使用常見弱密碼');
  return { ok: problems.length === 0, problems };
}

function assertStrong(plain) {
  const r = strength(plain);
  if (!r.ok) {
    const e = new Error('密碼強度不足：' + r.problems.join('、'));
    e.status = 400;
    throw e;
  }
}

module.exports = { hash, verify, strength, assertStrong };
