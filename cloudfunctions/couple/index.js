const cloud = require('wx-server-sdk');
const { randomUUID } = require('crypto');
const MENU = require('./menu');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const COLLECTION = 'store';
const DOC_ID = 'state';

const now = () => new Date().toISOString();
const newId = () => randomUUID();
const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());

const DEFAULT_ICE = ['标准冰', '少冰', '去冰', '热'];
const DEFAULT_SUGAR = ['标准糖', '少糖', '半糖', '微糖', '无糖'];
const DEFAULT_TOPPINGS = () => [
  { id: 'cream', name: '忌廉顶', price: 4, sort: 1, active: true },
  { id: 'pecan', name: '碧根果碎', price: 2, sort: 2, active: true },
  { id: 'cranberry', name: '蔓越莓干', price: 2, sort: 3, active: true },
  { id: 'pearl', name: '黑糖珍珠', price: 3, sort: 4, active: true },
  { id: 'cheese', name: '芝士奶盖', price: 5, sort: 5, active: true },
  { id: 'osmanthus', name: '桂花冻', price: 3, sort: 6, active: true },
];
// 不同业态的默认小料，品牌建好后可在后台改
const TEA_TOPPINGS = [
  ['忌廉顶', 4],
  ['碧根果碎', 2],
  ['蔓越莓干', 2],
  ['黑糖珍珠', 3],
  ['芝士奶盖', 5],
  ['桂花冻', 3],
];
const COFFEE_TOPPINGS = [
  ['加浓缩', 5],
  ['香草糖浆', 3],
  ['焦糖酱', 3],
  ['榛果糖浆', 3],
  ['奶油顶', 4],
  ['肉桂粉', 1],
];
// 不含奶的咖啡单品
const MILKLESS = /美式|冷萃|冰摇|浓缩|柠檬茶|纯茶|纯绿妍/;

function fail(message, code = 'BAD_REQUEST') {
  const error = new Error(message);
  error.code = code;
  throw error;
}

// 把品牌菜单展开成 categories / products
function buildMenu() {
  const categories = [];
  const products = [];
  MENU.brands.forEach((brand, bi) => {
    const coffee = brand.group === 'coffee';
    const milks = (brand.milks || []).map((m, mi) => ({
      id: `${brand.id}-milk-${mi + 1}`,
      name: String(m[0]),
      price: Number(m[1]) || 0,
      sort: mi + 1,
      active: true,
    }));
    const toppings = (coffee ? COFFEE_TOPPINGS : TEA_TOPPINGS).map((t, ti) => ({
      id: `${brand.id}-top-${ti + 1}`,
      name: String(t[0]),
      price: Number(t[1]) || 0,
      sort: ti + 1,
      active: true,
    }));
    categories.push({
      id: brand.id,
      name: brand.name,
      subtitle: brand.subtitle || '',
      group: coffee ? 'coffee' : 'tea',
      sort: bi + 1,
      active: true,
      milks,
      toppings,
    });
    (brand.drinks || []).forEach((d, di) => {
      const price = Number(d[1]) || 0;
      const name = String(d[0]);
      const withMilk = coffee && !MILKLESS.test(name);
      products.push({
        id: `${brand.id}-${di + 1}`,
        categoryId: brand.id,
        name,
        subtitle: String(d[2] || ''),
        description: `${brand.name} · ${d[2] || '招牌'}`,
        price,
        priceLarge: price + 4,
        priceVenti: coffee ? price + 7 : 0,
        art: brand.art || 'tea',
        tag: di === 0 ? '招牌' : '',
        stock: 99,
        limit: 5,
        sort: di + 1,
        active: true,
        iced: !(brand.id === 'house' && di >= 10),
        milkIds: withMilk ? milks.map((m) => m.id) : [],
        toppingIds: toppings.map((t) => t.id),
      });
    });
  });
  return { categories, products };
}

function seed() {
  const at = now();
  const menu = buildMenu();
  return {
    config: {
      name: '茶颜悦狗',
      announcement: '今日现煮，一杯一杯认真做。',
      dailyCoins: 20,
      initialCoins: 200,
      maintenance: false,
      adminKey: 'chayan2026',
      ice: DEFAULT_ICE.slice(),
      sugar: DEFAULT_SUGAR.slice(),
      menuVersion: MENU.version,
    },
    toppings: DEFAULT_TOPPINGS(),
    users: [],
    categories: menu.categories,
    products: menu.products,
    orders: [],
    entries: [],
    events: [],
    logs: [],
    createdAt: at,
  };
}

async function load() {
  try {
    const res = await db.collection(COLLECTION).doc(DOC_ID).get();
    const state = res.data.value;
    if (!state.entries) state.entries = [];
    if (!Array.isArray(state.toppings) || !state.toppings.length) state.toppings = DEFAULT_TOPPINGS();
    if (!state.config.ice || !state.config.ice.length) state.config.ice = DEFAULT_ICE.slice();
    if (!state.config.sugar || !state.config.sugar.length) state.config.sugar = DEFAULT_SUGAR.slice();
    state.products.forEach((p) => {
      if (p.iced === undefined) p.iced = p.categoryId !== 'snack';
    });
    // 旧状态里的门店名统一改成现在的品牌名
    if (state.config.name === '茶颜小馆') state.config.name = '茶颜悦狗';
    // 菜单改版：按品牌分类 + 杯型/奶类，一次性替换菜单，订单和用户保留
    if (!state.config.menuVersion || state.config.menuVersion < MENU.version) {
      const menu = buildMenu();
      state.categories = menu.categories;
      state.products = menu.products;
      state.config.menuVersion = MENU.version;
    }
    return state;
  } catch (error) {
    if (
      error.errCode === -1 ||
      /not exist|does not exist|cannot find/i.test(error.errMsg || error.message || '')
    ) {
      const state = seed();
      await save(state);
      return state;
    }
    throw error;
  }
}

async function save(state) {
  await db.collection(COLLECTION).doc(DOC_ID).set({
    data: { value: state, updatedAt: db.serverDate() },
  });
}

async function mutate(fn) {
  const state = await load();
  const result = await fn(state);
  await save(state);
  return result;
}

function user(state, uid) {
  return state.users.find((u) => u.id === uid) || fail('请先登录', 'NOT_FOUND');
}

function pushEvent(state, u, text, delta, orderId) {
  state.events.unshift({
    id: newId(),
    userId: u.id,
    text,
    delta,
    orderId,
    createdAt: now(),
  });
  if (state.events.length > 500) state.events.length = 500;
}

function publicUser(u) {
  const { openid, ...rest } = u;
  return rest;
}

// ---------- 业务 ----------
async function login(openid) {
  return mutate((state) => {
    let u = state.users.find((x) => x.openid === openid);
    if (!u) {
      u = {
        id: newId(),
        openid,
        name: '微信用户',
        avatar: '',
        balance: state.config.initialCoins,
        lastClaim: '',
        createdAt: now(),
        lastSeen: now(),
      };
      state.users.push(u);
      pushEvent(state, u, '欢迎光临，送出新人积分', u.balance);
    }
    u.lastSeen = now();
    return publicUser(u);
  });
}

async function catalog() {
  const state = await load();
  const categories = state.categories.filter((c) => c.active).sort((a, b) => a.sort - b.sort);
  const { adminKey, ...config } = state.config;
  const order = new Map(categories.map((c, i) => [c.id, i]));
  return {
    categories,
    products: state.products
      .filter((p) => p.active && order.has(p.categoryId))
      .sort(
        (a, b) =>
          order.get(a.categoryId) - order.get(b.categoryId) || (a.sort || 0) - (b.sort || 0),
      ),
    toppings: (state.toppings || []).filter((t) => t.active).sort((a, b) => a.sort - b.sort),
    ice: config.ice || DEFAULT_ICE,
    sugar: config.sugar || DEFAULT_SUGAR,
    config,
    demo: false,
  };
}

async function profile(uid) {
  const state = await load();
  const u = user(state, uid);
  return {
    ...publicUser(u),
    orders: state.orders.filter((o) => o.userId === uid),
    entries: (state.entries || [])
      .filter((e) => e.kind !== 'vent' || e.userId === uid)
      .map((e) => ({
        ...e,
        author: state.users.find((x) => x.id === e.userId)?.name || '顾客',
        mine: e.userId === uid,
      })),
    events: state.events.filter((e) => e.userId === uid).slice(0, 200),
    canClaim: u.lastClaim !== today(),
  };
}

async function profileUpdate(uid, body) {
  return mutate((state) => {
    const u = user(state, uid);
    if (typeof body.name === 'string' && body.name.trim()) u.name = body.name.trim().slice(0, 20);
    if (typeof body.avatar === 'string') u.avatar = body.avatar.slice(0, 300);
    u.lastSeen = now();
    return publicUser(u);
  });
}

async function claim(uid) {
  return mutate((state) => {
    const u = user(state, uid);
    if (u.lastClaim === today()) fail('今天已经签到过了');
    u.lastClaim = today();
    u.balance += state.config.dailyCoins;
    pushEvent(state, u, '每日签到', state.config.dailyCoins);
    return publicUser(u);
  });
}

async function order(uid, body) {
  return mutate((state) => {
    const u = user(state, uid);
    if (state.config.maintenance) fail('门店正在休息，请稍后再来');
    const items = (body.items || []).map((i) => {
      const product = state.products.find((p) => p.id === i.productId && p.active);
      if (!product) fail('有商品已下架，请刷新菜单');
      const quantity = Math.max(1, Math.min(99, Number(i.quantity) || 1));
      if (product.stock < quantity) fail(`${product.name}余量不足`);
      // 杯型：中杯 / 大杯 / 超大杯（超大杯由商品 priceVenti > 0 决定）
      const ventiPrice = Number(product.priceVenti) || 0;
      const largePrice = Number(product.priceLarge) || product.price;
      let size = { id: 'medium', name: '中杯', price: product.price };
      if (i.size === 'venti' && ventiPrice > 0) size = { id: 'venti', name: '超大杯', price: ventiPrice };
      else if (i.size === 'large') size = { id: 'large', name: '大杯', price: largePrice };
      // 奶类：品牌配了奶单、且这个单品勾选了才出现
      const category = state.categories.find((c) => c.id === product.categoryId) || {};
      const milkPool = (category.milks || []).filter((m) => m.active !== false);
      const milks = Array.isArray(product.milkIds)
        ? milkPool.filter((m) => product.milkIds.includes(m.id))
        : milkPool;
      const milk = milks.length ? milks.find((m) => m.id === i.milkId) || milks[0] : null;
      const milkName = milk ? milk.name : '';
      const milkPrice = milk ? Number(milk.price) || 0 : 0;
      const iced = product.iced !== false;
      const ice = iced ? String(i.ice || '').slice(0, 8) : '';
      const sugar = iced ? String(i.sugar || '').slice(0, 8) : '';
      // 小料：同样按品牌配置 + 单品勾选过滤
      const toppingPool = (category.toppings || []).filter((t) => t.active !== false);
      const allowedToppings = Array.isArray(product.toppingIds)
        ? toppingPool.filter((t) => product.toppingIds.includes(t.id))
        : toppingPool;
      const toppingIds = Array.from(new Set((i.toppingIds || []).slice(0, 8).map(String)));
      const toppings = toppingIds
        .map((id) => allowedToppings.find((t) => t.id === id))
        .filter(Boolean)
        .map((t) => ({ id: t.id, name: t.name, price: Number(t.price) || 0 }));
      const extra = toppings.reduce((n, t) => n + t.price, 0);
      const price = size.price + milkPrice + extra;
      const spec = [size.name, milkName, ice, sugar, toppings.map((t) => t.name).join('·')]
        .filter(Boolean)
        .join(' / ');
      return {
        productId: product.id,
        categoryId: product.categoryId,
        name: product.name,
        price,
        basePrice: size.price,
        quantity,
        size: size.id,
        sizeName: size.name,
        milkId: milk ? milk.id : '',
        milkName,
        milkPrice,
        ice,
        sugar,
        toppings,
        spec,
      };
    });
    if (!items.length) fail('请先选择商品');
    const total = items.reduce((n, i) => n + i.price * i.quantity, 0);
    if (u.balance < total) fail('积分不足，可以每日签到领取');
    for (const item of items) {
      state.products.find((p) => p.id === item.productId).stock -= item.quantity;
    }
    u.balance -= total;
    u.lastSeen = now();
    const record = {
      id: newId(),
      userId: uid,
      status: 'pending',
      total,
      note: String(body.note || '').slice(0, 200),
      requestId: body.requestId || '',
      fingerprint: '',
      items,
      createdAt: now(),
      updatedAt: now(),
    };
    state.orders.unshift(record);
    pushEvent(
      state,
      u,
      `下单：${items.map((i) => `${i.name}${i.spec ? `(${i.spec})` : ''}×${i.quantity}`).join('、')}`,
      -total,
      record.id,
    );
    return record;
  });
}

async function transition(uid, orderId, body, admin = false) {
  return mutate((state) => {
    const o = state.orders.find((x) => x.id === orderId) || fail('找不到这个订单', 'NOT_FOUND');
    if (!admin && o.userId !== uid) fail('这个订单不属于你', 'FORBIDDEN');
    const u = user(state, o.userId);
    const action = body.action;
    if (action === 'cancel') {
      if (o.status === 'cancelled') return o;
      if (o.status === 'completed') fail('已完成的订单不能取消');
      o.status = 'cancelled';
      u.balance += o.total;
      for (const i of o.items) {
        const p = state.products.find((x) => x.id === i.productId);
        if (p) p.stock += i.quantity;
      }
      pushEvent(state, u, '订单已取消，积分原数退回', o.total, o.id);
    } else {
      if (!admin) fail('订单状态由门店处理', 'FORBIDDEN');
      const target = action === 'accept' ? 'accepted' : 'completed';
      if (o.status === target) return o;
      if (o.status !== (action === 'accept' ? 'pending' : 'accepted'))
        fail('订单状态已变化，请刷新后重试');
      o.status = target;
      pushEvent(state, u, target === 'accepted' ? '门店已接单，正在制作' : '订单已完成', undefined, o.id);
    }
    o.updatedAt = now();
    return o;
  });
}

async function entry(uid, body) {
  return mutate((state) => {
    const u = user(state, uid);
    const kind = ['wish', 'blessing', 'vent'].includes(body.kind) ? body.kind : 'wish';
    const text = String(body.text || '').trim();
    if (!text) fail('请写点内容');
    const e = {
      id: newId(),
      kind,
      userId: uid,
      text: text.slice(0, 300),
      createdAt: now(),
      resolved: false,
      reactions: [],
    };
    state.entries.unshift(e);
    u.lastSeen = now();
    if (kind !== 'vent') pushEvent(state, u, kind === 'wish' ? '在许愿墙留下一个愿望' : '在祈福墙写下一句祝福');
    return e;
  });
}

async function react(uid, entryId, body) {
  return mutate((state) => {
    user(state, uid);
    const e = state.entries.find((x) => x.id === entryId) || fail('找不到这张便笺', 'NOT_FOUND');
    if (e.kind === 'vent' && e.userId !== uid) fail('这张便笺只有本人可见', 'FORBIDDEN');
    if (body.action === 'delete') {
      if (e.userId !== uid) fail('只能删除自己的便笺', 'FORBIDDEN');
      state.entries = state.entries.filter((x) => x.id !== entryId);
      return { deleted: true };
    }
    if (body.action === 'resolve') {
      if (e.userId !== uid) fail('只能标记自己的愿望', 'FORBIDDEN');
      e.resolved = true;
    } else if (!e.reactions.includes(uid)) {
      e.reactions.push(uid);
    }
    return e;
  });
}

async function admin(key) {
  const state = await load();
  const expected = state.config.adminKey || 'chayan2026';
  if (key !== expected) fail('管理密码不正确', 'FORBIDDEN');
  const valid = state.orders.filter((o) => o.status !== 'cancelled');
  const kindLabel = { wish: '许愿墙', blessing: '祈福墙', vent: '出气筒' };
  return {
    ...state,
    users: state.users.map(publicUser),
    toppings: (state.toppings || []).slice().sort((a, b) => a.sort - b.sort),
    entries: (state.entries || []).map((e) => ({
      ...e,
      author: state.users.find((x) => x.id === e.userId)?.name || '顾客',
      kindLabel: kindLabel[e.kind] || e.kind,
    })),
    events: undefined,
    stats: {
      orders: state.orders.length,
      pending: state.orders.filter((o) => o.status === 'pending').length,
      completed: state.orders.filter((o) => o.status === 'completed').length,
      activeUsers: state.users.filter(
        (u) => Date.now() - new Date(u.lastSeen).getTime() < 7 * 86400000,
      ).length,
      categories: state.categories.map((c) => ({
        name: c.name,
        quantity: valid
          .flatMap((o) => o.items)
          .filter((i) => i.categoryId === c.id)
          .reduce((n, i) => n + i.quantity, 0),
      })),
    },
  };
}

// 奶类 / 小料这类可选项：有传就整体替换，没传就保留原样
function optionList(list, prefix, fallback) {
  if (!Array.isArray(list)) return fallback || [];
  return list
    .map((m, i) => ({
      id: (m && m.id) || `${prefix}-${i + 1}`,
      name: String((m && m.name) || '').slice(0, 12),
      price: Math.max(0, Number(m && m.price) || 0),
      sort: i + 1,
      active: m && m.active === false ? false : true,
    }))
    .filter((m) => m.name);
}

async function save_(kind, entityId, body) {  return mutate((state) => {
    const removing = body && body.action === 'delete';
    if (kind === 'categories') {
      const old = state.categories.find((c) => c.id === entityId);
      if (entityId !== 'new' && !old) fail('分类不存在', 'NOT_FOUND');
      if (removing) {
        if (state.products.some((p) => p.categoryId === entityId && p.active))
          fail('分类下还有商品，先下架或移走商品');
        state.categories = state.categories.filter((c) => c.id !== entityId);
        return { deleted: true };
      }
      const baseId = old ? old.id : newId();
      const value = {
        id: baseId,
        name: String(body.name || '').slice(0, 12),
        subtitle: String(body.subtitle || '').slice(0, 40),
        group: body.group === 'coffee' ? 'coffee' : 'tea',
        sort: Number(body.sort) || 0,
        active: body.active === undefined ? true : !!body.active,
        milks: optionList(body.milks, `${baseId}-milk`, old && old.milks),
        toppings: optionList(body.toppings, `${baseId}-top`, old && old.toppings),
      };
      if (!value.name) fail('请填写分类名称');
      if (old) Object.assign(old, value);
      else state.categories.push(value);
      return value;
    }
    if (kind === 'products') {
      if (removing) {
        const before = state.products.length;
        state.products = state.products.filter((p) => p.id !== entityId);
        if (state.products.length === before) fail('商品不存在', 'NOT_FOUND');
        return { deleted: true };
      }
      if (!state.categories.some((c) => c.id === body.categoryId)) fail('请选择有效分类');
      const old = state.products.find((p) => p.id === entityId);
      if (entityId !== 'new' && !old) fail('商品不存在', 'NOT_FOUND');
      const value = {
        id: old ? old.id : newId(),
        categoryId: body.categoryId,
        name: String(body.name || '').slice(0, 24),
        subtitle: String(body.subtitle || '').slice(0, 60),
        description: String(body.description || '').slice(0, 500),
        price: Math.max(0, Number(body.price) || 0),
        priceLarge: Math.max(0, Number(body.priceLarge) || Number(body.price) || 0),
        priceVenti: Math.max(0, Number(body.priceVenti) || 0),
        stock: Math.max(0, Number(body.stock) || 0),
        limit: Math.max(1, Number(body.limit) || 5),
        sort: Number(body.sort) || 0,
        active: body.active === undefined ? true : !!body.active,
        iced: body.iced === undefined ? body.categoryId !== 'snack' : !!body.iced,
        milkIds: Array.isArray(body.milkIds)
          ? body.milkIds.map(String).slice(0, 20)
          : (old && old.milkIds) || [],
        toppingIds: Array.isArray(body.toppingIds)
          ? body.toppingIds.map(String).slice(0, 20)
          : (old && old.toppingIds) || [],
        art: body.art || 'tea',
        tag: String(body.tag || '').slice(0, 16),
      };
      if (!value.name) fail('请填写商品名称');
      if (old) Object.assign(old, value);
      else state.products.push(value);
      return value;
    }
    if (kind === 'toppings') {
      if (removing) {
        const before = state.toppings.length;
        state.toppings = state.toppings.filter((t) => t.id !== entityId);
        if (state.toppings.length === before) fail('小料不存在', 'NOT_FOUND');
        return { deleted: true };
      }
      const old = state.toppings.find((t) => t.id === entityId);
      if (entityId !== 'new' && !old) fail('小料不存在', 'NOT_FOUND');
      const value = {
        id: old ? old.id : newId(),
        name: String(body.name || '').slice(0, 12),
        price: Math.max(0, Number(body.price) || 0),
        sort: Number(body.sort) || 0,
        active: body.active === undefined ? true : !!body.active,
      };
      if (!value.name) fail('请填写小料名称');
      if (old) Object.assign(old, value);
      else state.toppings.push(value);
      return value;
    }
    if (kind === 'entries') {
      const e = state.entries.find((x) => x.id === entityId);
      if (!e) fail('便笺不存在', 'NOT_FOUND');
      if (removing) {
        state.entries = state.entries.filter((x) => x.id !== entityId);
        return { deleted: true };
      }
      if (body.text !== undefined) e.text = String(body.text).slice(0, 300);
      if (body.action === 'resolve') e.resolved = true;
      return e;
    }
    if (kind === 'config') {
      const next = {
        ...state.config,
        name: String(body.name || state.config.name).slice(0, 20),
        announcement: String(body.announcement || '').slice(0, 120),
        dailyCoins: Math.max(0, Number(body.dailyCoins) || 0),
        initialCoins: Math.max(0, Number(body.initialCoins) || 0),
        maintenance: !!body.maintenance,
      };
      const ice = String(body.ice || '')
        .split(/[，,、\s]+/)
        .filter(Boolean)
        .slice(0, 8);
      const sugar = String(body.sugar || '')
        .split(/[，,、\s]+/)
        .filter(Boolean)
        .slice(0, 8);
      if (ice.length) next.ice = ice;
      if (sugar.length) next.sugar = sugar;
      const newKey = String(body.newAdminKey || '').trim();
      if (newKey) {
        if (newKey.length < 4) fail('管理密码至少 4 位');
        next.adminKey = newKey;
      }
      state.config = next;
      return state.config;
    }
    if (kind === 'users') {
      const u = user(state, entityId);
      const delta = Number(body.delta) || 0;
      if (u.balance + delta < 0) fail('积分不能为负数');
      if (body.name) u.name = String(body.name).slice(0, 20);
      u.balance += delta;
      pushEvent(state, u, `门店调整：${String(body.reason || '调整').slice(0, 100)}`, delta);
      return publicUser(u);
    }
    fail('不支持的管理操作', 'NOT_FOUND');
  });
}

// ---------- 入口 ----------
exports.main = async (event) => {
  const { path, method = 'GET', body = {}, query = {} } = event || {};
  const { OPENID } = cloud.getWXContext();
  try {
    if (!path) fail('缺少接口路径');

    // 登录只需要 openid，无需 code / AppSecret
    if (path === 'login') {
      if (!OPENID) fail('无法识别微信身份', 'UNAUTHORIZED');
      return { ok: true, data: await login(OPENID) };
    }

    // 以下接口以 openid 定位用户
    const state = await load();
    const me = state.users.find((u) => u.openid === OPENID);

    if (path === 'catalog') return { ok: true, data: await catalog() };
    if (path === 'health') return { ok: true, data: { ok: true, mode: 'cloud' } };

    if (path === 'profile') {
      const uid = query.userId || (me && me.id);
      if (!uid) fail('请先登录', 'UNAUTHORIZED');
      return { ok: true, data: await profile(uid) };
    }
    if (path === 'profile-update') {
      if (!me) fail('请先登录', 'UNAUTHORIZED');
      return { ok: true, data: await profileUpdate(me.id, body) };
    }
    if (path === 'claim') {
      if (!me) fail('请先登录', 'UNAUTHORIZED');
      return { ok: true, data: await claim(me.id) };
    }
    if (path === 'order') {
      if (!me) fail('请先登录', 'UNAUTHORIZED');
      return { ok: true, data: await order(me.id, body) };
    }
    if (path === 'order-action') {
      if (!me) fail('请先登录', 'UNAUTHORIZED');
      return { ok: true, data: await transition(me.id, event.orderId, body) };
    }
    if (path === 'entry') {
      if (!me) fail('请先登录', 'UNAUTHORIZED');
      return { ok: true, data: await entry(me.id, body) };
    }
    if (path === 'entry-action') {
      if (!me) fail('请先登录', 'UNAUTHORIZED');
      return { ok: true, data: await react(me.id, event.entryId, body) };
    }
    if (path === 'admin') return { ok: true, data: await admin(query.adminKey) };
    if (path === 'admin-order') {
      const snapshot = await load();
      const expected = snapshot.config.adminKey || 'chayan2026';
      if (body.adminKey !== expected) fail('管理密码不正确', 'FORBIDDEN');
      return { ok: true, data: await transition('', event.orderId, body, true) };
    }
    if (path === 'admin-save') {
      const snapshot = await load();
      const expected = snapshot.config.adminKey || 'chayan2026';
      if (body.adminKey !== expected) fail('管理密码不正确', 'FORBIDDEN');
      return { ok: true, data: await save_(event.kind, event.entityId, body) };
    }

    fail('接口不存在', 'NOT_FOUND');
  } catch (error) {
    console.error('cloud function error', path, error);
    return {
      ok: false,
      message: error.message || '门店暂时忙不过来，请稍后重试',
      code: error.code || 'ERROR',
    };
  }
};
