'use strict';
const express = require('express');
const rateLimit = require('express-rate-limit');
const { col } = require('../db/mongo');
const { asyncHandler } = require('../middleware/errors');
const { verifyCsrf } = require('../middleware/csrf');

const router = express.Router();

router.use(express.json({ limit: '32kb' }));

const checkLimiter = rateLimit({
  windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: '操作過於頻繁，請稍後再試。' },
});

const LEVEL_ORDER = { green: 1, amber: 2, red: 3 };

const VERDICT = {
  red: {
    level: 'red',
    headline: '建議儘速尋求醫療專業評估',
    lead: '你勾選的項目中，包含一般被視為需要優先處理的警訊。這類情況不適合以非醫療的方式繼續處理。',
    actions: [
      '暫停任何修剪、削磨、去角質或外用處理',
      '保持該部位清潔乾燥，避免摩擦與壓迫',
      '拍照記錄目前狀況與開始時間',
      '儘快安排醫療機構的評估',
    ],
    specialties: ['家庭醫學科', '皮膚科', '外科 / 整形外科', '新陳代謝科'],
  },
  amber: {
    level: 'amber',
    headline: '建議安排醫療評估，先不要繼續非醫療處理',
    lead: '你勾選的項目，原因通常無法只靠外觀判斷。在原因釐清之前，持續處理可能讓變化更難被觀察。',
    actions: [
      '暫停會改變外觀的處理（打磨、修整、遮蓋）',
      '記錄變化的時間軸，每兩週拍照一次',
      '維持基本清潔與乾爽',
      '安排一次醫療專業評估，確認原因後再決定照護方式',
    ],
    specialties: ['皮膚科', '外科 / 整形外科', '家庭醫學科'],
  },
  green: {
    level: 'green',
    headline: '目前多屬日常照護範圍，持續觀察即可',
    lead: '你勾選的項目，通常可以從日常照護與生活習慣著手。若情況改變，再重新檢視一次。',
    actions: [
      '維持每天檢視足部的習慣，包含足底與趾縫',
      '洗後確實擦乾，保濕但避開趾縫',
      '指甲平剪，不剪太短',
      '選擇合腳、透氣的鞋襪',
    ],
    specialties: [],
  },
  none: {
    level: 'none',
    headline: '尚未勾選任何項目',
    lead: '請先勾選符合你目前狀況的敘述，我們會提供對應的下一步建議。',
    actions: [],
    specialties: [],
  },
};

/** 足部狀況自我檢視：僅提供衛教與就醫指引，不進行診斷 */
router.post('/check', checkLimiter, verifyCsrf, asyncHandler(async (req, res) => {
  const raw = Array.isArray(req.body?.selected) ? req.body.selected : [];
  const slugs = raw
    .filter((s) => typeof s === 'string')
    .map((s) => s.slice(0, 60))
    .slice(0, 40);

  if (!slugs.length) return res.json({ ...VERDICT.none, matched: [] });

  const items = await col('checkitems').find({ slug: { $in: slugs } }).sort({ order: 1 }).toArray();
  if (!items.length) return res.json({ ...VERDICT.none, matched: [] });

  let top = 'green';
  for (const it of items) {
    if ((LEVEL_ORDER[it.level] || 0) > LEVEL_ORDER[top]) top = it.level;
  }

  const verdict = VERDICT[top];
  const matched = items
    .filter((i) => i.level === top)
    .map((i) => ({ label: i.label, why: i.why, level: i.level }));

  const specialties = verdict.specialties.length
    ? await col('mednetwork').find({ name: { $in: verdict.specialties } }).sort({ order: 1 }).toArray()
    : [];

  // 僅記錄彙總統計，不留存任何可識別個人的資料
  col('checkstats').insertOne({
    at: new Date(), level: top, count: items.length, slugs: items.map((i) => i.slug),
  }).catch(() => {});

  return res.json({
    ...verdict,
    matched,
    specialties: specialties.map((s) => ({ name: s.name, scope: s.scope, note: s.note })),
    disclaimer: '本結果僅為健康教育與就醫指引資訊，不構成診斷、治療建議或醫療行為，也不能取代醫療專業人員的判斷。',
  });
}));

module.exports = router;
