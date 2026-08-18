'use strict';
const { MongoClient } = require('mongodb');
const config = require('../config');

let client = null;
let db = null;

async function connect() {
  if (db) return db;
  client = new MongoClient(config.mongo.uri, {
    maxPoolSize: 20,
    serverSelectionTimeoutMS: 5000,
    ignoreUndefined: true,
  });
  await client.connect();
  db = client.db(config.mongo.db);
  await db.command({ ping: 1 });
  await ensureIndexes(db);
  return db;
}

function getDb() {
  if (!db) throw new Error('資料庫尚未連線，請先呼叫 connect()');
  return db;
}

const col = (name) => getDb().collection(name);

async function ensureIndexes(database) {
  const c = (n) => database.collection(n);
  await Promise.all([
    c('users').createIndexes([
      { key: { email: 1 }, unique: true },
      { key: { role: 1 } },
    ]),
    c('articles').createIndexes([
      { key: { slug: 1 }, unique: true },
      { key: { status: 1, publishedAt: -1 } },
      { key: { category: 1, status: 1, publishedAt: -1 } },
      { key: { tags: 1 } },
      { key: { title: 'text', summary: 'text', body: 'text' }, name: 'article_text' },
    ]),
    c('categories').createIndexes([
      { key: { slug: 1 }, unique: true },
      { key: { order: 1 } },
    ]),
    c('courses').createIndexes([
      { key: { slug: 1 }, unique: true },
      { key: { level: 1 } },
    ]),
    c('partners').createIndexes([
      { key: { createdAt: -1 } },
      { key: { status: 1, createdAt: -1 } },
    ]),
    c('messages').createIndexes([
      { key: { createdAt: -1 } },
      { key: { status: 1, createdAt: -1 } },
    ]),
    c('auditlogs').createIndexes([
      { key: { at: -1 } },
      { key: { actorEmail: 1, at: -1 } },
      { key: { at: 1 }, expireAfterSeconds: 60 * 60 * 24 * 365 },
    ]),
    c('loginattempts').createIndexes([
      { key: { key: 1 }, unique: true },
      { key: { updatedAt: 1 }, expireAfterSeconds: 60 * 60 * 24 },
    ]),
    c('checkitems').createIndexes([
      { key: { order: 1 } },
      { key: { slug: 1 }, unique: true },
    ]),
    c('mednetwork').createIndexes([{ key: { order: 1 } }]),
    c('checkstats').createIndexes([
      { key: { at: -1 } },
      { key: { at: 1 }, expireAfterSeconds: 60 * 60 * 24 * 730 },
    ]),
    c('settings').createIndexes([{ key: { key: 1 }, unique: true }]),
  ]);
}

async function close() {
  if (client) await client.close();
  client = null;
  db = null;
}

module.exports = { connect, getDb, col, close };
