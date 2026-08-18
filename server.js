'use strict';
const path = require('path');
const express = require('express');
const compression = require('compression');
const session = require('express-session');
const MongoStore = require('connect-mongo');

const config = require('./src/config');
const { connect, close } = require('./src/db/mongo');
const sec = require('./src/middleware/security');
const { csrfToken } = require('./src/middleware/csrf');
const { loadUser } = require('./src/middleware/auth');
const { notFound, errorHandler } = require('./src/middleware/errors');

async function createApp() {
  await connect();

  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));
  app.set('x-powered-by', false);
  app.set('etag', 'strong');

  app.use(sec.cspNonce);
  app.use(sec.helmetMiddleware());
  app.use(sec.hardenHeaders);
  app.use(compression());

  // 樣板共用變數：放在 session 之前，錯誤頁在任何階段都能正確渲染
  app.use((req, res, next) => {
    res.locals.brand = config.brand;
    res.locals.adminPath = config.admin.path;
    res.locals.currentPath = req.path;
    res.locals.year = new Date().getFullYear();
    res.locals.currentUser = null;
    res.locals.csrf = () => '';
    next();
  });

  // 靜態檔（先於 session，省掉不必要的 store 讀取）
  app.use('/static', express.static(path.join(__dirname, 'public'), {
    maxAge: config.isProd ? '30d' : 0,
    etag: true,
    dotfiles: 'ignore',
    setHeaders: (res, filePath) => {
      if (filePath.includes(`${path.sep}uploads${path.sep}`)) {
        res.setHeader('Content-Disposition', 'inline');
        res.setHeader('X-Content-Type-Options', 'nosniff');
      }
    },
  }));

  app.use(express.urlencoded({ extended: false, limit: '256kb' }));
  app.use(express.json({ limit: '256kb' }));
  app.use(sec.sanitizeInput);

  app.use(session({
    name: config.session.cookieName,
    secret: config.session.secret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    proxy: config.trustProxy > 0,
    store: MongoStore.create({
      mongoUrl: config.mongo.uri,
      dbName: config.mongo.db,
      collectionName: 'sessions',
      ttl: config.session.absoluteMs / 1000,
      touchAfter: 60,
      // session 內容在寫入 MongoDB 前先加密（即使資料庫被讀走也拿不到登入狀態）。
      // connect-mongo 的 crypto 與預設 stringify 併用會造成二次 JSON.parse，
      // 因此明確指定 serialize（unserialize 會自動退回 identity）。
      crypto: { secret: config.session.storeKey },
      serialize: JSON.stringify,
    }),
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.session.secure,
      maxAge: config.session.idleMs,
      path: '/',
    },
  }));

  app.use(loadUser);
  app.use(csrfToken);

  app.use(sec.publicLimiter);
  app.use('/', require('./src/routes/site'));
  app.use('/api', require('./src/routes/api'));
  app.use(config.admin.path, sec.adminIpAllowlist, sec.adminLimiter, require('./src/routes/admin'));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

if (require.main === module) {
  createApp()
    .then((app) => {
      const server = app.listen(config.port, config.host, () => {
        console.log('');
        console.log('  甲醫聯 NAILMED LINK — 足部健康專業協作平台');
        console.log(`  ▸ 前台   http://${config.host}:${config.port}/`);
        console.log(`  ▸ 後台   http://${config.host}:${config.port}${config.admin.path}`);
        console.log(`  ▸ 環境   ${config.env}  |  DB ${config.mongo.db}`);
        console.log('');
      });
      const shutdown = async (sig) => {
        console.log(`\n[${sig}] 正在關閉…`);
        server.close(async () => { await close(); process.exit(0); });
        setTimeout(() => process.exit(1), 8000).unref();
      };
      process.on('SIGINT', () => shutdown('SIGINT'));
      process.on('SIGTERM', () => shutdown('SIGTERM'));
    })
    .catch((err) => {
      console.error('[啟動失敗]', err.message);
      process.exit(1);
    });
}

module.exports = { createApp };
