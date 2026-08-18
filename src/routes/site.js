'use strict';
const express = require('express');
const { col } = require('../db/mongo');
const { asyncHandler } = require('../middleware/errors');
const { verifyCsrf } = require('../middleware/csrf');
const { formLimiter } = require('../middleware/security');
const { check, ValidationError } = require('../lib/validate');
const config = require('../config');

const router = express.Router();

const PAGE_SIZE = 9;
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const view = (name, extra = {}) => ({ page: name, ...extra });

/* ─── 首頁 ───────────────────────────────────────────── */
router.get('/', asyncHandler(async (req, res) => {
  const [latest, categories, checkitems] = await Promise.all([
    col('articles').find({ status: 'published' }, {
      projection: { body: 0 }, sort: { publishedAt: -1 }, limit: 6,
    }).toArray(),
    col('categories').find({}).sort({ order: 1 }).toArray(),
    col('checkitems').find({}).sort({ order: 1 }).limit(8).toArray(),
  ]);
  res.render('site/home', view('home', {
    title: `${config.brand.zh}｜${config.brand.positioning}`,
    description: '甲醫聯 NAILMED LINK 是足部健康專業協作平台，提供足部健康教育、風險辨識與就醫指引，協助你找到正確的下一步。',
    latest, categories, checkitems,
  }));
}));

/* ─── 品牌 ───────────────────────────────────────────── */
router.get('/about', asyncHandler(async (req, res) => {
  res.render('site/about', view('about', {
    title: '關於甲醫聯',
    description: '甲醫聯的使命、願景、核心精神 CARE → KNOW → STOP → REFER → MEDICAL，以及我們刻意不做的事。',
  }));
}));

/* ─── 足部健康百科 ────────────────────────────────────── */
router.get('/encyclopedia', asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const category = typeof req.query.category === 'string' ? req.query.category.slice(0, 40) : '';
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : '';

  const filter = { status: 'published' };
  if (category) filter.category = category;
  if (q) {
    const re = new RegExp(escapeRe(q), 'i');
    filter.$or = [{ title: re }, { summary: re }, { tags: re }];
  }

  const [items, total, categories] = await Promise.all([
    col('articles').find(filter, {
      projection: { body: 0 },
      sort: { publishedAt: -1 },
      skip: (page - 1) * PAGE_SIZE,
      limit: PAGE_SIZE,
    }).toArray(),
    col('articles').countDocuments(filter),
    col('categories').find({}).sort({ order: 1 }).toArray(),
  ]);

  res.render('site/encyclopedia', view('encyclopedia', {
    title: '足部健康百科',
    description: '從指甲、皮膚、傷口到糖尿病足，建立可以判斷「照護還是就醫」的足部健康知識。',
    items, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), category, q, categories,
  }));
}));

router.get('/encyclopedia/:slug', asyncHandler(async (req, res, next) => {
  const slug = String(req.params.slug || '').slice(0, 120);
  const article = await col('articles').findOne({ slug, status: 'published' });
  if (!article) return next();

  col('articles').updateOne({ _id: article._id }, { $inc: { views: 1 } }).catch(() => {});
  const [category, related] = await Promise.all([
    col('categories').findOne({ slug: article.category }),
    col('articles').find(
      { status: 'published', category: article.category, _id: { $ne: article._id } },
      { projection: { body: 0 }, sort: { publishedAt: -1 }, limit: 3 },
    ).toArray(),
  ]);

  return res.render('site/article', view('encyclopedia', {
    title: article.title,
    description: article.summary,
    article, category, related,
  }));
}));

/* ─── 自我檢視 ────────────────────────────────────────── */
router.get('/check', asyncHandler(async (req, res) => {
  const items = await col('checkitems').find({}).sort({ order: 1 }).toArray();
  const groups = [];
  for (const it of items) {
    let g = groups.find((x) => x.name === it.group);
    if (!g) { g = { name: it.group, items: [] }; groups.push(g); }
    g.items.push(it);
  }
  res.render('site/check', view('check', {
    title: '照護，還是應該尋求醫療評估？',
    description: '以衛教為目的的足部狀況自我檢視，協助你判斷下一步該做什麼。本工具不進行診斷。',
    groups,
  }));
}));

/* ─── ACADEMY ───────────────────────────────────────── */
router.get('/academy', asyncHandler(async (req, res) => {
  const courses = await col('courses').find({}).sort({ level: 1 }).toArray();
  res.render('site/academy', view('academy', {
    title: '甲醫聯 ACADEMY 專業教育',
    description: '足部照護第一線的風險辨識、界線判斷與轉介實務教育系統，LEVEL 1 到 LEVEL 5。',
    courses,
  }));
}));

/* ─── LINK 轉介流程 ──────────────────────────────────── */
router.get('/link', asyncHandler(async (req, res) => {
  res.render('site/link', view('link', {
    title: '甲醫聯 LINK 專業資源連結',
    description: '從發現問題、辨識界線、提供就醫資訊到進入醫療機構的標準化流程。',
  }));
}));

/* ─── MED NETWORK ───────────────────────────────────── */
router.get('/network', asyncHandler(async (req, res) => {
  const specialties = await col('mednetwork').find({}).sort({ order: 1 }).toArray();
  res.render('site/network', view('network', {
    title: '甲醫聯 MED NETWORK 合作醫療資源網',
    description: '足部相關問題常見的醫療專業類別與適用情境說明。診斷與治療由依法設立之醫療機構負責。',
    specialties,
  }));
}));

/* ─── PARTNERS ──────────────────────────────────────── */
router.get('/partners', asyncHandler(async (req, res) => {
  res.render('site/partners', view('partners', {
    title: '成為甲醫聯合作夥伴',
    description: '足部照護品牌、美容產業、藥局、長照機構與企業健康服務的合作入口。',
    sent: req.query.sent === '1',
    form: {}, errors: {},
  }));
}));

router.post('/partners', formLimiter, verifyCsrf, asyncHandler(async (req, res) => {
  if (req.body.website) return res.redirect('/partners?sent=1'); // honeypot
  try {
    const data = check(req.body, {
      company: { required: true, label: '單位名稱', max: 80 },
      contact: { required: true, label: '聯絡人', max: 40 },
      email: { required: true, type: 'email', label: 'Email', max: 120 },
      phone: { type: 'phone', label: '電話', max: 20 },
      industry: { required: true, label: '產業類別', enum: ['足部照護', '美容產業', '藥局', '長照機構', '銀髮產業', '企業健康服務', '其他'] },
      scale: { label: '規模', max: 40 },
      interest: { type: 'array', maxItems: 6, max: 40 },
      message: { label: '需求說明', max: 2000 },
    });
    await col('partners').insertOne({
      ...data, status: 'new', createdAt: new Date(),
      ip: String(req.ip || '').replace(/^::ffff:/, ''),
      ua: String(req.get('user-agent') || '').slice(0, 200),
    });
    return res.redirect('/partners?sent=1');
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).render('site/partners', view('partners', {
        title: '成為甲醫聯合作夥伴',
        description: '足部照護品牌、美容產業、藥局、長照機構與企業健康服務的合作入口。',
        sent: false, form: req.body, errors: err.fields,
      }));
    }
    throw err;
  }
}));

/* ─── 聯絡 ───────────────────────────────────────────── */
router.get('/contact', asyncHandler(async (req, res) => {
  res.render('site/contact', view('contact', {
    title: '聯絡甲醫聯',
    description: '媒體、合作、教育訓練與一般諮詢的聯絡方式。本站不提供個人醫療諮詢。',
    sent: req.query.sent === '1', form: {}, errors: {},
  }));
}));

router.post('/contact', formLimiter, verifyCsrf, asyncHandler(async (req, res) => {
  if (req.body.website) return res.redirect('/contact?sent=1');
  try {
    const data = check(req.body, {
      name: { required: true, label: '姓名', max: 40 },
      email: { required: true, type: 'email', label: 'Email', max: 120 },
      topic: { required: true, label: '主題', enum: ['合作洽談', '教育訓練', '媒體採訪', '內容回饋', '其他'] },
      message: { required: true, min: 10, label: '內容', max: 3000 },
    });
    await col('messages').insertOne({
      ...data, status: 'new', createdAt: new Date(),
      ip: String(req.ip || '').replace(/^::ffff:/, ''),
    });
    return res.redirect('/contact?sent=1');
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(400).render('site/contact', view('contact', {
        title: '聯絡甲醫聯',
        description: '媒體、合作、教育訓練與一般諮詢的聯絡方式。',
        sent: false, form: req.body, errors: err.fields,
      }));
    }
    throw err;
  }
}));

/* ─── 法律頁 ─────────────────────────────────────────── */
const LEGAL = {
  disclaimer: { title: '免責聲明', file: 'disclaimer' },
  privacy: { title: '隱私權政策', file: 'privacy' },
  terms: { title: '網站使用條款', file: 'terms' },
};
router.get('/legal/:doc', asyncHandler(async (req, res, next) => {
  const doc = LEGAL[String(req.params.doc || '')];
  if (!doc) return next();
  return res.render('site/legal', view('legal', { title: doc.title, description: doc.title, doc: doc.file }));
}));

/* ─── SEO / 健康檢查 ─────────────────────────────────── */
router.get('/robots.txt', (req, res) => {
  const lines = [
    'User-agent: *',
    'Allow: /',
    `Disallow: ${config.admin.path}`,
    `Sitemap: ${req.protocol}://${req.get('host')}/sitemap.xml`,
    '',
  ];
  res.type('text/plain').send(lines.join('\n'));
});

router.get('/sitemap.xml', asyncHandler(async (req, res) => {
  const base = `${req.protocol}://${req.get('host')}`;
  const statics = ['/', '/about', '/encyclopedia', '/check', '/academy', '/link', '/network', '/partners', '/contact'];
  const articles = await col('articles')
    .find({ status: 'published' }, { projection: { slug: 1, updatedAt: 1, publishedAt: 1 } })
    .toArray();
  const url = (loc, lastmod, priority) => {
    const lm = lastmod ? `<lastmod>${new Date(lastmod).toISOString().slice(0, 10)}</lastmod>` : '';
    return `  <url><loc>${loc}</loc>${lm}<priority>${priority}</priority></url>`;
  };
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...statics.map((p) => url(base + p, null, p === '/' ? '1.0' : '0.8')),
    ...articles.map((a) => url(`${base}/encyclopedia/${encodeURIComponent(a.slug)}`, a.updatedAt || a.publishedAt, '0.6')),
    '</urlset>',
  ].join('\n');
  res.type('application/xml').send(body);
}));

router.get('/healthz', asyncHandler(async (req, res) => {
  await col('settings').findOne({}, { projection: { _id: 1 } });
  res.json({ ok: true, service: 'nailmed-link', time: new Date().toISOString() });
}));

module.exports = router;
