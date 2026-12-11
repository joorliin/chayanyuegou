import { randomUUID } from 'node:crypto';
import { HttpException } from '@nestjs/common';
import { z } from 'zod';
import type { State, User, Entry } from './model.js';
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
    art: z.enum(['hug', 'tea', 'moon', 'movie', 'bowl', 'letter', 'flower', 'garden']),
    tag: z.string().trim().max(16),
  })
  .strict();
function user(s: State, uid: string): User {
  return s.users.find((u) => u.id === uid) || fail('请先登录', 404);
}
function event(s: State, u: User, text: string, delta?: number, orderId?: string) {
  s.events.unshift({
    id: id(),
    userId: u.id,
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
        persona: z.string().max(32).optional(),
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
        u = {
          id: id(),
          openid: wx.openid,
          name: '微信用户',
          avatar: '',
          balance: s.config.initialCoins,
          lastClaim: '',
          createdAt: now(),
          lastSeen: now(),
        };
        s.users.push(u);
        event(s, u, '欢迎光临，送出新人积分', u.balance);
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
      orders: s.orders.filter((o) => o.userId === uid),
      entries: (s.entries || [])
        .filter((e) => e.kind !== 'vent' || e.userId === uid)
        .map((e) => ({
          ...e,
          author: s.users.find((x) => x.id === e.userId)?.name || '顾客',
          mine: e.userId === uid,
        })),
      events: s.events.filter((e) => e.userId === uid).slice(0, 200),
      canClaim: u.lastClaim !== day(),
    };
  }
  async profileUpdate(uid: string, body: unknown) {
    const b = z
      .object({ name: str(20).optional(), avatar: z.string().max(300).optional() })
      .strict()
      .parse(body);
    return this.db.write((s) => {
      const u = user(s, uid);
      if (b.name !== undefined) u.name = b.name;
      if (b.avatar !== undefined) u.avatar = b.avatar;
      u.lastSeen = now();
      return publicUser(u);
    });
  }
  async setAvatar(uid: string, avatar: string) {
    return this.db.write((s) => {
      const u = user(s, uid);
      u.avatar = avatar;
      u.lastSeen = now();
      return publicUser(u);
    });
  }
  async claim(uid: string) {
    return this.db.write((s) => {
      const u = user(s, uid);
      if (u.lastClaim === day()) fail('今天已经签到过了');
      u.lastClaim = day();
      u.balance += s.config.dailyCoins;
      u.lastSeen = now();
      event(s, u, '每日签到', s.config.dailyCoins);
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
      if (s.config.maintenance) fail('门店正在休息，请稍后再来', 503);
      if (new Set(b.items.map((i) => i.productId)).size !== b.items.length)
        fail('同一商品请合并数量');
      const items = b.items.map((i) => {
        const product = s.products.find(
          (p) =>
            p.id === i.productId &&
            p.active &&
            s.categories.some((c) => c.id === p.categoryId && c.active),
        );
        if (!product) return fail('有商品已下架，请刷新菜单');
        if (product.stock < i.quantity) fail(`${product.name}余量不足`);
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
      if (u.balance < total) fail('积分不足，可以每日签到领取');
      for (const item of items)
        s.products.find((p) => p.id === item.productId)!.stock -= item.quantity;
      u.balance -= total;
      u.lastSeen = now();
      const order = {
        id: id(),
        userId: uid,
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
      event(s, u, `下单：${items.map((i) => `${i.name}×${i.quantity}`).join('、')}`, -total, order.id);
      return order;
    });
  }
  async transition(uid: string, orderId: string, body: unknown, admin = false) {
    const b = z
      .object({ action: z.enum(['accept', 'complete', 'cancel']) })
      .strict()
      .parse(body);
    return this.db.write((s) => {
      const o = s.orders.find((x) => x.id === orderId) || fail('找不到这个订单', 404);
      if (!admin && o.userId !== uid) fail('这个订单不属于你', 403);
      const u = user(s, o.userId);
      if (b.action === 'cancel') {
        if (o.status === 'cancelled') return o;
        if (o.status === 'completed') fail('已完成的订单不能取消');
        o.status = 'cancelled';
        u.balance += o.total;
        for (const i of o.items) {
          const p = s.products.find((x) => x.id === i.productId);
          if (p) p.stock += i.quantity;
        }
        event(s, u, '订单已取消，积分原数退回', o.total, o.id);
      } else {
        if (!admin) fail('订单状态由门店处理', 403);
        const target = b.action === 'accept' ? 'accepted' : 'completed';
        if (o.status === target) return o;
        if (o.status !== (b.action === 'accept' ? 'pending' : 'accepted'))
          fail('订单状态已变化，请刷新后重试', 409);
        o.status = target;
        event(s, u, target === 'accepted' ? '门店已接单，正在制作' : '订单已完成', undefined, o.id);
      }
      o.updatedAt = now();
      if (admin) log(s, '订单处理', o.id, b.action);
      return o;
    });
  }
  async entry(uid: string, body: unknown) {
    const b = z
      .object({ kind: z.enum(['wish', 'blessing', 'vent']), text: str(300) })
      .strict()
      .parse(body);
    return this.db.write((s) => {
      const u = user(s, uid);
      const e: Entry = {
        id: id(),
        kind: b.kind,
        userId: uid,
        text: b.text,
        createdAt: now(),
        resolved: false,
        reactions: [],
      };
      (s.entries ||= []).unshift(e);
      u.lastSeen = now();
      if (b.kind !== 'vent')
        event(s, u, b.kind === 'wish' ? '在许愿墙留下一个愿望' : '在祈福墙写下一句祝福');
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
      const entries = (s.entries ||= []);
      const e = entries.find((x) => x.id === entryId) || fail('找不到这张便笺', 404);
      if (e.kind === 'vent' && e.userId !== uid) fail('这张便笺只有本人可见', 403);
      if (b.action === 'delete') {
        if (e.userId !== uid) fail('只能删除自己的便笺', 403);
        s.entries = entries.filter((x) => x.id !== entryId);
        return { deleted: true };
      }
      if (b.action === 'resolve') {
        if (e.userId !== uid) fail('只能标记自己的愿望', 403);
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
      events: undefined,
      stats: {
        orders: s.orders.length,
        pending: s.orders.filter((o) => o.status === 'pending').length,
        completed: s.orders.filter((o) => o.status === 'completed').length,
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
        if (entityId !== 'new' && !old) fail('商品不存在', 404);
        const value = { ...b, id: old?.id || id() };
        if (old) Object.assign(old, value);
        else s.products.push(value);
        log(s, '保存商品', value.id, value.name);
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
        if (u.balance + b.delta < 0) fail('积分不能为负数');
        u.name = b.name;
        u.balance += b.delta;
        event(s, u, `门店调整：${b.reason}`, b.delta);
        log(s, '更新用户', u.id, JSON.stringify(b));
        return publicUser(u);
      });
    }
    return fail('不支持的管理操作', 404);
  }
}
