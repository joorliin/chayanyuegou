import { randomBytes, randomUUID } from 'node:crypto';
import { HttpException } from '@nestjs/common';
import { z } from 'zod';
import type { State, User } from './model.js';
import { Database } from './database.js';

const id = () => randomUUID();
const now = () => new Date().toISOString();
const day = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
function fail(message: string, status = 400): never {
  throw new HttpException(message, status);
}
const str = (max: number) => z.string().trim().min(1).max(max);
const count = (max = 100000) => z.number().int().min(0).max(max);
const categorySchema = z
  .object({ name: str(12), subtitle: str(40), sort: count(9999), active: z.boolean() })
  .strict();
const productSchema = z
  .object({
    categoryId: str(80),
    name: str(24),
    subtitle: str(60),
    description: str(500),
    price: count(10000),
    stock: count(),
    limit: z.number().int().min(1).max(99),
    sort: count(9999),
    active: z.boolean(),
    art: z.enum(['hug', 'tea', 'moon', 'movie', 'bowl', 'letter', 'flower']),
    tag: z.string().trim().max(16),
  })
  .strict();
function user(s: State, uid: string): User {
  return s.users.find((u) => u.id === uid) || fail('请先进入小馆', 404);
}
function partner(s: State, u: User): User {
  const p = s.users.find((x) => x.id === u.partnerId && x.partnerId === u.id);
  return p || fail('请先在「我的」绑定另一半');
}
function event(s: State, u: User, text: string, delta?: number, orderId?: string) {
  s.events.unshift({
    id: id(),
    userId: u.id,
    partnerId: u.partnerId || undefined,
    text,
    delta,
    orderId,
    createdAt: now(),
  });
}
function log(s: State, action: string, target: string, detail: string) {
  s.logs.unshift({ id: id(), action, target, detail, createdAt: now() });
}
const publicUser = ({ openid, ...u }: User) => u;

export class Domain {
  constructor(
    public db: Database,
    public demo = false,
  ) {}
  async login(body: unknown) {
    const b = z
      .object({
        mode: z.enum(['demo', 'wechat']),
        code: z.string().max(256).optional(),
        persona: z.enum(['demo-a', 'demo-b']).optional(),
      })
      .strict()
      .parse(body);
    if (b.mode === 'demo') {
      if (!this.demo) fail('体验入口未开启', 403);
      return this.db.write((s) => {
        const u = user(s, b.persona || 'demo-a');
        u.lastSeen = now();
        return publicUser(u);
      });
    }
    if (!b.code) fail('缺少微信登录凭证');
    if (!process.env.WX_APP_ID || !process.env.WX_APP_SECRET)
      fail('尚未配置微信登录，请配置服务端 AppID 和 AppSecret', 503);
    let wx: { openid?: string; errcode?: number };
    try {
      const query = new URLSearchParams({
        appid: process.env.WX_APP_ID!,
        secret: process.env.WX_APP_SECRET!,
        js_code: b.code!,
        grant_type: 'authorization_code',
      });
      const response = await fetch(`https://api.weixin.qq.com/sns/jscode2session?${query}`, {
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) fail('微信登录服务暂不可用，请稍后再试', 503);
      wx = (await response.json()) as typeof wx;
    } catch {
      return fail('微信登录服务暂不可用，请稍后再试', 503);
    }
    if (!wx.openid || wx.errcode) fail('微信登录已失效，请重新登录');
    return this.db.write((s) => {
      let u = s.users.find((x) => x.openid === wx.openid);
      if (!u) {
        let invite = randomBytes(4).toString('hex').toUpperCase();
        while (s.users.some((x) => x.invite === invite))
          invite = randomBytes(4).toString('hex').toUpperCase();
        u = {
          id: id(),
          openid: wx.openid,
          name: '小馆新朋友',
          balance: s.config.initialCoins,
          partnerId: null,
          invite,
          lastClaim: '',
          createdAt: now(),
          lastSeen: now(),
        };
        s.users.push(u);
        event(s, u, '初次见面，收下这份心意', u.balance);
      }
      u.lastSeen = now();
      return publicUser(u);
    });
  }
  async catalog() {
    const s = await this.db.read();
    const categories = s.categories.filter((c) => c.active).sort((a, b) => a.sort - b.sort);
    return {
      categories,
      products: s.products
        .filter((p) => p.active && categories.some((c) => c.id === p.categoryId))
        .sort((a, b) => a.sort - b.sort),
      config: s.config,
      demo: this.demo,
    };
  }
  async profile(uid: string) {
    const s = await this.db.read();
    const u = user(s, uid);
    return {
      ...publicUser(u),
      partner: s.users.filter((x) => x.id === u.partnerId).map(publicUser)[0] || null,
      coupons: s.coupons.filter((c) => c.userId === uid),
      orders: s.orders.filter((o) => o.userId === uid || o.partnerId === uid),
      events: s.events.filter((e) => e.userId === uid || e.partnerId === uid).slice(0, 200),
      entries: s.entries.filter(
        (e) => (e.userId === uid || e.partnerId === uid) && (e.kind !== 'vent' || e.userId === uid),
      ),
      canClaim: u.lastClaim !== day(),
    };
  }
  async profileUpdate(uid: string, body: unknown) {
    const b = z
      .object({ name: str(20) })
      .strict()
      .parse(body);
    return this.db.write((s) => {
      const u = user(s, uid);
      u.name = b.name;
      event(s, u, '更新了小馆昵称');
      return publicUser(u);
    });
  }
  async pair(uid: string, body: unknown) {
    const b = z
      .object({ invite: str(16) })
      .strict()
      .parse(body);
    return this.db.write((s) => {
      const u = user(s, uid);
      if (u.partnerId) fail('你已绑定另一半');
      const p = s.users.find((x) => x.invite === b.invite.toUpperCase());
      if (!p || p.id === uid) fail('邀请码不正确');
      if (p.partnerId) fail('对方已绑定另一半');
      u.partnerId = p.id;
      p.partnerId = uid;
      event(s, u, `${u.name}与${p.name}，小馆开张了`);
      return publicUser(u);
    });
  }
  async claim(uid: string) {
    return this.db.write((s) => {
      const u = user(s, uid);
      if (u.lastClaim === day()) fail('今天的心意已经领过啦');
      u.lastClaim = day();
      u.balance += s.config.dailyCoins;
      u.lastSeen = now();
      event(s, u, '领取每日心意', s.config.dailyCoins);
      return publicUser(u);
    });
  }
  async order(uid: string, body: unknown) {
    const b = z
      .object({
        requestId: z.string().uuid(),
        note: z.string().trim().max(200).default(''),
        items: z
          .array(
            z.object({ productId: str(80), quantity: z.number().int().min(1).max(99) }).strict(),
          )
          .min(1)
          .max(30),
      })
      .strict()
      .parse(body);
    return this.db.write((s) => {
      const u = user(s, uid);
      const fingerprint = JSON.stringify({
        note: b.note,
        items: [...b.items].sort((a, b) => a.productId.localeCompare(b.productId)),
      });
      const previous = s.orders.find((o) => o.userId === uid && o.requestId === b.requestId);
      if (previous) {
        if (previous.fingerprint !== fingerprint) fail('本次请求内容已变化，请重新确认', 409);
        return previous;
      }
      if (s.config.maintenance) fail('小馆正在休息，请稍后再来', 503);
      const p = partner(s, u);
      if (new Set(b.items.map((i) => i.productId)).size !== b.items.length)
        fail('互动项目不可重复提交');
      const items = b.items.map((i) => {
        const product = s.products.find(
          (p) =>
            p.id === i.productId &&
            p.active &&
            s.categories.some((c) => c.id === p.categoryId && c.active),
        );
        if (!product) return fail('有项目已下架，请刷新菜单');
        if (product.stock < i.quantity) fail(`${product.name}余量不足`);
        // Per-person, per-Shanghai-day limit; cancelled orders release the quota.
        const already = s.orders
          .filter(
            (o) =>
              o.userId === uid &&
              o.status !== 'cancelled' &&
              new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(
                new Date(o.createdAt),
              ) === day(),
          )
          .flatMap((o) => o.items)
          .filter((x) => x.productId === product.id)
          .reduce((n, x) => n + x.quantity, 0);
        if (already + i.quantity > product.limit) fail(`${product.name}每日限点${product.limit}份`);
        return {
          productId: product.id,
          categoryId: product.categoryId,
          name: product.name,
          price: product.price,
          quantity: i.quantity,
        };
      });
      const total = items.reduce((n, i) => n + i.price * i.quantity, 0);
      if (u.balance < total) fail('爱心币不够啦，可以领取每日心意');
      for (const item of items)
        s.products.find((p) => p.id === item.productId)!.stock -= item.quantity;
      u.balance -= total;
      u.lastSeen = now();
      const order = {
        id: id(),
        userId: uid,
        partnerId: p.id,
        status: 'pending' as const,
        total,
        note: b.note,
        requestId: b.requestId,
        fingerprint,
        items,
        createdAt: now(),
        updatedAt: now(),
      };
      s.orders.unshift(order);
      event(s, u, `送出一份心意：${items.map((i) => i.name).join('、')}`, -total, order.id);
      return order;
    });
  }
  async transition(uid: string, orderId: string, body: unknown, admin = false) {
    const b = z
      .object({ action: z.enum(['accept', 'complete', 'cancel']) })
      .strict()
      .parse(body);
    return this.db.write((s) => {
      const o = s.orders.find((x) => x.id === orderId) || fail('找不到这份心意', 404);
      if (!admin && o.userId !== uid && o.partnerId !== uid) fail('这份心意不属于你们', 403);
      const u = user(s, o.userId);
      if (b.action === 'cancel') {
        if (o.status === 'cancelled') return o;
        if (o.status === 'completed') fail('已完成的心意不能取消');
        o.status = 'cancelled';
        u.balance += o.total;
        for (const i of o.items) {
          const p = s.products.find((x) => x.id === i.productId);
          if (p) p.stock += i.quantity;
        }
        event(s, u, '心意已取消，爱心币原数退回', o.total, o.id);
      } else {
        if (!admin && uid !== o.partnerId) fail('请由收到心意的另一半操作', 403);
        const target = b.action === 'accept' ? 'accepted' : 'completed';
        if (o.status === target) return o;
        if (o.status !== (b.action === 'accept' ? 'pending' : 'accepted'))
          fail('订单状态已变化，请刷新后重试', 409);
        o.status = target;
        if (target === 'completed')
          for (const i of o.items)
            for (let n = 0; n < i.quantity; n++)
              s.coupons.unshift({
                id: id(),
                userId: o.userId,
                partnerId: o.partnerId,
                orderId: o.id,
                name: i.name,
                status: 'available',
                createdAt: now(),
              });
        event(
          s,
          u,
          target === 'accepted' ? '另一半接下了你的心意' : '心意已确认，互动券已放入券包',
          undefined,
          o.id,
        );
      }
      o.updatedAt = now();
      if (admin) log(s, '订单处理', o.id, b.action);
      return o;
    });
  }
  async redeem(uid: string, couponId: string) {
    return this.db.write((s) => {
      const c =
        s.coupons.find((c) => c.id === couponId && c.userId === uid) || fail('找不到这张券', 404);
      if (c.status === 'used') return c;
      c.status = 'used';
      c.usedAt = now();
      const u = user(s, uid);
      u.lastSeen = now();
      event(s, u, `使用了「${c.name}」互动券`, undefined, c.orderId);
      return c;
    });
  }
  async entry(uid: string, body: unknown) {
    const b = z
      .object({ kind: z.enum(['wish', 'blessing', 'vent']), text: str(300) })
      .strict()
      .parse(body);
    return this.db.write((s) => {
      const u = user(s, uid);
      const p = partner(s, u);
      const e = {
        id: id(),
        ...b,
        userId: uid,
        partnerId: p.id,
        createdAt: now(),
        resolved: false,
        reactions: [],
      };
      s.entries.unshift(e);
      u.lastSeen = now();
      if (b.kind !== 'vent')
        event(s, u, b.kind === 'wish' ? '在许愿墙留下一个愿望' : '送出一份平安祝福');
      return e;
    });
  }
  async react(uid: string, entryId: string, body: unknown) {
    const b = z
      .object({ action: z.enum(['heart', 'resolve', 'delete']) })
      .strict()
      .parse(body);
    return this.db.write((s) => {
      user(s, uid);
      const e =
        s.entries.find(
          (x) =>
            x.id === entryId && (x.userId === uid || (x.partnerId === uid && x.kind !== 'vent')),
        ) || fail('找不到这张便笺', 404);
      if (b.action === 'delete') {
        if (e.userId !== uid) fail('只能删除自己的便笺', 403);
        s.entries = s.entries.filter((x) => x.id !== entryId);
        return { deleted: true };
      }
      if (b.action === 'resolve') {
        e.resolved = true;
      } else if (!e.reactions.includes(uid)) e.reactions.push(uid);
      return e;
    });
  }
  async admin() {
    const s = await this.db.read();
    const valid = s.orders.filter((o) => o.status !== 'cancelled');
    return {
      ...s,
      users: s.users.map(publicUser),
      entries: undefined,
      events: undefined,
      stats: {
        orders: s.orders.length,
        pending: s.orders.filter((o) => o.status === 'pending').length,
        couponUses: s.coupons.filter((c) => c.status === 'used').length,
        activeUsers: s.users.filter(
          (u) => Date.now() - new Date(u.lastSeen).getTime() < 7 * 86400000,
        ).length,
        categories: s.categories.map((c) => ({
          name: c.name,
          quantity: valid
            .flatMap((o) => o.items)
            .filter((i) => i.categoryId === c.id)
            .reduce((n, i) => n + i.quantity, 0),
        })),
      },
    };
  }
  async save(kind: string, entityId: string, body: unknown) {
    if (kind === 'categories') {
      const b = categorySchema.parse(body);
      return this.db.write((s) => {
        const old = s.categories.find((c) => c.id === entityId);
        if (entityId !== 'new' && !old) fail('分类不存在', 404);
        const value = { ...b, id: old?.id || id() };
        if (old) Object.assign(old, value);
        else s.categories.push(value);
        log(s, '保存分类', value.id, value.name);
        return value;
      });
    }
    if (kind === 'products') {
      const b = productSchema.parse(body);
      return this.db.write((s) => {
        if (!s.categories.some((c) => c.id === b.categoryId)) fail('请选择有效分类');
        const old = s.products.find((p) => p.id === entityId);
        if (entityId !== 'new' && !old) fail('项目不存在', 404);
        const value = { ...b, id: old?.id || id() };
        if (old) Object.assign(old, value);
        else s.products.push(value);
        log(s, '保存互动项目', value.id, value.name);
        return value;
      });
    }
    if (kind === 'config') {
      const b = z
        .object({
          name: str(20),
          announcement: str(120),
          dailyCoins: count(1000),
          initialCoins: count(10000),
          maintenance: z.boolean(),
        })
        .strict()
        .parse(body);
      return this.db.write((s) => {
        s.config = b;
        log(s, '更新配置', 'config', JSON.stringify(b));
        return b;
      });
    }
    if (kind === 'users') {
      const b = z
        .object({ name: str(20), delta: z.number().int().min(-10000).max(10000), reason: str(100) })
        .strict()
        .parse(body);
      return this.db.write((s) => {
        const u = user(s, entityId);
        if (u.balance + b.delta < 0) fail('余额不能为负数');
        u.name = b.name;
        u.balance += b.delta;
        event(s, u, `小馆调整：${b.reason}`, b.delta);
        log(s, '更新用户', u.id, JSON.stringify(b));
        return publicUser(u);
      });
    }
    return fail('不支持的管理操作', 404);
  }
}
