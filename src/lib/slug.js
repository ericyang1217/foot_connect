'use strict';
/** 中文標題也能產生穩定 slug：拉丁字轉 kebab-case，中文保留（URL 會自動百分比編碼）。 */
function slugify(input, fallbackPrefix = 'item') {
  const base = String(input || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['"’“”]/g, '')
    .replace(/[^\p{Letter}\p{Number}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return base || `${fallbackPrefix}-${Date.now().toString(36)}`;
}

/** 產生唯一 slug（碰撞時加 -2, -3 …） */
async function uniqueSlug(collection, desired, excludeId = null) {
  let slug = slugify(desired);
  let n = 1;
  /* eslint-disable no-await-in-loop */
  while (true) {
    const q = { slug };
    if (excludeId) q._id = { $ne: excludeId };
    const hit = await collection.findOne(q, { projection: { _id: 1 } });
    if (!hit) return slug;
    n += 1;
    slug = `${slugify(desired)}-${n}`;
  }
}

module.exports = { slugify, uniqueSlug };
