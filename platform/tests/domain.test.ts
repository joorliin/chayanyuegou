import 'reflect-metadata';
import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Database } from '../server/database.js';
import { Domain } from '../server/domain.js';
import { seed } from '../server/seed.js';
let db: Database, domain: Domain;
before(async () => {
  db = await new Database().init({ demo: true });
  domain = new Domain(db, true);
});
after(async () => {
  await db.close();
});
beforeEach(async () => {
  await db.write((s) => Object.assign(s, seed(true)));
});
const order = (quantity = 1, productId = 'hug', requestId = randomUUID()) => ({
  requestId,
  note: '今晚见',
  items: [{ productId, quantity }],
});
test('complete mutual order → one coupon per item → use once', async () => {
  const o = await domain.order('demo-a', order(2));
  assert.equal(o.total, 40);
  assert.equal((await domain.profile('demo-a')).balance, 480);
  await assert.rejects(domain.transition('demo-a', o.id, { action: 'accept' }), /另一半/);
  await assert.rejects(domain.transition('demo-b', o.id, { action: 'complete' }), /状态/);
  await domain.transition('demo-b', o.id, { action: 'accept' });
  await domain.transition('demo-b', o.id, { action: 'complete' });
  await domain.transition('demo-b', o.id, { action: 'complete' });
  const p = await domain.profile('demo-a');
  assert.equal(p.coupons.length, 2);
  await assert.rejects(domain.redeem('demo-b', p.coupons[0].id), /找不到/);
  await domain.redeem('demo-a', p.coupons[0].id);
  await domain.redeem('demo-a', p.coupons[0].id);
  assert.equal((await domain.admin()).stats.couponUses, 1);
  await assert.rejects(domain.transition('demo-a', o.id, { action: 'cancel' }), /已完成/);
});
test('network retries and concurrent duplicate submissions debit once', async () => {
  const b = order();
  const result = await Promise.all(Array.from({ length: 8 }, () => domain.order('demo-a', b)));
  assert.equal(new Set(result.map((o) => o.id)).size, 1);
  const p = await domain.profile('demo-a');
  assert.equal(p.balance, 500);
  assert.equal(p.orders.length, 1);
  await assert.rejects(domain.order('demo-a', { ...b, note: 'changed' }), /请求内容/);
});
test('overselling is prevented across concurrent orders; cancellation refunds once', async () => {
  await db.write((s) => {
    s.products[0].stock = 1;
  });
  const results = await Promise.allSettled([
    domain.order('demo-a', order()),
    domain.order('demo-b', order()),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const state = await db.read();
  assert.equal(
    state.users.reduce((n, u) => n + u.balance, 0),
    1020,
  );
  assert.equal(state.products[0].stock, 0);
  const o = state.orders[0];
  await Promise.all([
    domain.transition('demo-a', o.id, { action: 'cancel' }),
    domain.transition('demo-b', o.id, { action: 'cancel' }),
  ]);
  const after = await db.read();
  assert.equal(after.products[0].stock, 1);
  assert.equal(
    after.users.reduce((n, u) => n + u.balance, 0),
    1040,
  );
});
test('insufficient balance rolls back all state; malformed items rejected', async () => {
  await db.write((s) => {
    s.users[0].balance = 1;
  });
  const before = await db.read();
  await assert.rejects(domain.order('demo-a', order()), /不够/);
  assert.deepEqual(await db.read(), before);
  for (const quantity of [-1, 0, 1.5, 100])
    await assert.rejects(domain.order('demo-a', order(quantity)));
  const b = order();
  await assert.rejects(domain.order('demo-a', { ...b, items: [...b.items, ...b.items] }), /重复/);
  await assert.rejects(domain.order('demo-a', { ...b, total: 0 }));
});
test('daily limit aggregates orders, cancelled quota is released, hidden categories cannot be ordered', async () => {
  const o = await domain.order('demo-a', order(4));
  await assert.rejects(domain.order('demo-a', order(2)), /每日限/);
  await domain.transition('demo-a', o.id, { action: 'cancel' });
  await domain.order('demo-a', order(5));
  await db.write((s) => {
    s.categories[0].active = false;
  });
  await assert.rejects(domain.order('demo-b', order()), /下架/);
  assert.equal(
    (await domain.catalog()).products.some((p) => p.id === 'hug'),
    false,
  );
});
test('check-in once per Shanghai day, including concurrency', async () => {
  const results = await Promise.allSettled([domain.claim('demo-a'), domain.claim('demo-a')]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal((await domain.profile('demo-a')).balance, 540);
  assert.equal((await domain.profile('demo-a')).canClaim, false);
});
test('private vent does not leak to partner or admin; wishes shared and outsider excluded', async () => {
  const vent = await domain.entry('demo-a', { kind: 'vent', text: '私人烦恼' });
  const wish = await domain.entry('demo-a', { kind: 'wish', text: '一起看海' });
  assert.equal((await domain.profile('demo-a')).entries.length, 2);
  assert.equal((await domain.profile('demo-b')).entries.length, 1);
  assert.equal((await domain.admin()).entries, undefined);
  await assert.rejects(domain.react('demo-b', vent.id, { action: 'heart' }), /找不到/);
  await domain.react('demo-b', wish.id, { action: 'heart' });
  await domain.react('demo-b', wish.id, { action: 'heart' });
  assert.equal((await domain.profile('demo-b')).entries[0].reactions.length, 1);
  await assert.rejects(domain.react('demo-b', wish.id, { action: 'delete' }), /自己的/);
});
test('pairing enforces reciprocal one-to-one binding and self-pair exclusion', async () => {
  await db.write((s) => {
    s.users.forEach((u) => (u.partnerId = null));
  });
  await assert.rejects(domain.order('demo-a', order()), /绑定/);
  await assert.rejects(domain.pair('demo-a', { invite: 'TEA520' }), /不正确/);
  await domain.pair('demo-a', { invite: 'dog520' });
  assert.equal((await domain.profile('demo-b')).partner?.id, 'demo-a');
  await assert.rejects(domain.pair('demo-a', { invite: 'DOG520' }), /已绑定/);
});
test('admin writes validated data and audit records; counters derive from rows', async () => {
  const c = await domain.save('categories', 'new', {
    name: '一起出发',
    subtitle: '旅行的小约定',
    sort: 5,
    active: true,
  });
  assert.ok(c);
  await domain.save('users', 'demo-a', { name: '茶茶', delta: 10, reason: '测试奖励' });
  await assert.rejects(
    domain.save('users', 'demo-a', { name: '茶茶', delta: -1000, reason: '测试' }),
    /负数/,
  );
  const o = await domain.order('demo-a', order(2));
  await domain.transition('', o.id, { action: 'accept' }, true);
  const admin = await domain.admin();
  assert.equal(admin.logs.length, 3);
  assert.equal(admin.stats.orders, 1);
  assert.equal(admin.stats.categories[0].quantity, 2);
  assert.equal(admin.users[0].balance, 490);
});
test('maintenance rejects new orders, but allows cancellations', async () => {
  const o = await domain.order('demo-a', order());
  await db.write((s) => {
    s.config.maintenance = true;
  });
  await assert.rejects(domain.order('demo-a', order()), /休息/);
  await domain.transition('demo-a', o.id, { action: 'cancel' });
});
test('non-demo deployment cannot select a demo persona or expose openid', async () => {
  await assert.rejects(new Domain(db, false).login({ mode: 'demo' }), /未开启/);
  await db.write((s) => {
    s.users[0].openid = 'private-openid';
  });
  assert.equal('openid' in (await domain.profile('demo-a')), false);
  assert.equal('openid' in (await domain.admin()).users[0], false);
});
test('embedded PostgreSQL survives closing and reopening', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tea-db-'));
  let disk: Database | undefined;
  try {
    disk = await new Database().init({ dir, demo: true });
    await new Domain(disk, true).order('demo-a', order());
    await disk.close();
    disk = await new Database().init({ dir, demo: true });
    assert.equal((await new Domain(disk, true).profile('demo-a')).balance, 500);
    assert.equal((await disk.read()).orders.length, 1);
  } finally {
    await disk?.close();
    await rm(dir, { recursive: true, force: true });
  }
});
