'use strict';
/**
 * 建立或重設後台管理者帳號。
 *   node scripts/create-admin.js <email> <password> [姓名] [角色]
 * 角色：admin（預設） | editor | viewer
 * 若帳號已存在，會重設密碼並解除鎖定、強制登出所有舊 session。
 */
const { connect, col, close } = require('../src/db/mongo');
const password = require('../src/lib/password');

async function main() {
  const [email, pw, name = '系統管理者', role = 'admin'] = process.argv.slice(2);

  if (!email || !pw) {
    console.log('用法：node scripts/create-admin.js <email> <password> [姓名] [角色]');
    process.exit(1);
  }
  if (!/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(email)) {
    console.error('✗ Email 格式不正確');
    process.exit(1);
  }
  if (!['admin', 'editor', 'viewer'].includes(role)) {
    console.error('✗ 角色只能是 admin / editor / viewer');
    process.exit(1);
  }
  const st = password.strength(pw);
  if (!st.ok) {
    console.error('✗ 密碼強度不足：' + st.problems.join('、'));
    process.exit(1);
  }

  await connect();
  const lower = email.toLowerCase();
  const existing = await col('users').findOne({ email: lower });
  const passwordHash = await password.hash(pw);

  if (existing) {
    await col('users').updateOne({ _id: existing._id }, {
      $set: { passwordHash, role, name, status: 'active', passwordChangedAt: new Date() },
      $inc: { sessionVersion: 1 },
    });
    await col('loginattempts').deleteMany({ key: new RegExp('^' + lower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\|') });
    console.log(`✓ 已重設既有帳號 ${lower}（角色 ${role}），所有舊登入 session 已失效`);
  } else {
    await col('users').insertOne({
      email: lower, name, role, status: 'active', passwordHash,
      sessionVersion: 0, totpEnabled: false, createdAt: new Date(), passwordChangedAt: new Date(),
    });
    console.log(`✓ 已建立帳號 ${lower}（角色 ${role}）`);
  }

  console.log('  請登入後立即前往「我的帳號」啟用二階段驗證。');
  await close();
}

main().catch((e) => { console.error('✗ 失敗：', e.message); process.exit(1); });
