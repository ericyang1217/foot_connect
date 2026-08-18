'use strict';
const { connect, col, close } = require('./mongo');
const { categories, courses, mednetwork } = require('./content-taxonomy');
const { checkitems, settings } = require('./content-check');
const { sanitizeHtml } = require('../lib/sanitize');

const a1 = require('./content-articles').articles;
const a2 = require('./content-articles2').articles;
const allArticles = [...a1, ...a2];

const daysAgo = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);

async function upsertMany(name, docs, keyField = 'slug') {
  const c = col(name);
  let inserted = 0; let updated = 0;
  for (const doc of docs) {
    const res = await c.updateOne(
      { [keyField]: doc[keyField] },
      { $set: { ...doc, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } },
      { upsert: true },
    );
    if (res.upsertedCount) inserted += 1; else if (res.modifiedCount) updated += 1;
  }
  return { name, inserted, updated, total: docs.length };
}

async function run() {
  await connect();
  const results = [];

  results.push(await upsertMany('categories', categories));
  results.push(await upsertMany('courses', courses));
  results.push(await upsertMany('checkitems', checkitems));
  results.push(await upsertMany('settings', settings, 'key'));

  // mednetwork 沒有 slug，用 name 當鍵
  results.push(await upsertMany('mednetwork', mednetwork, 'name'));

  const articleDocs = allArticles.map((a, i) => ({
    ...a,
    body: sanitizeHtml(a.body.replace(/\n\s+/g, '\n').trim()),
    status: 'published',
    author: '甲醫聯編輯部',
    publishedAt: daysAgo(allArticles.length - i),
    views: 0,
  }));
  results.push(await upsertMany('articles', articleDocs));

  console.table(results);
  const counts = {};
  for (const n of ['articles', 'categories', 'courses', 'checkitems', 'mednetwork', 'settings', 'users']) {
    counts[n] = await col(n).countDocuments();
  }
  console.log('目前資料筆數：', counts);
  await close();
}

if (require.main === module) {
  run().catch((e) => { console.error('[seed] 失敗：', e); process.exit(1); });
}
module.exports = { run };
