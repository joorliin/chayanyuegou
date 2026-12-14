import { api, login, date, statuses, apiOrigin, uploadAvatar, resolveAvatar } from "../../services/couple";
import { coupleConfig } from "../../config/couple";

const emptyCatalog = {
  products: [],
  categories: [],
  toppings: [],
  ice: ["标准冰", "少冰", "去冰", "热"],
  sugar: ["标准糖", "少糖", "半糖", "微糖", "无糖"],
  config: {
    name: "茶颜悦狗",
    announcement: "今日现煮，一杯一杯认真做。",
    dailyCoins: 20,
  },
};

// 杯型价格
const sizeOf = (product, id) => {
  if (id === "venti" && product.priceVenti > 0)
    return { id: "venti", name: "超大杯", price: product.priceVenti };
  if (id === "large")
    return { id: "large", name: "大杯", price: product.priceLarge || product.price };
  return { id: "medium", name: "中杯", price: product.price };
};

const sizesOf = (product) => {
  const list = [
    { id: "medium", name: "中杯", price: product.price },
    { id: "large", name: "大杯", price: product.priceLarge || product.price },
  ];
  if (product.priceVenti > 0)
    list.push({ id: "venti", name: "超大杯", price: product.priceVenti });
  return list;
};

Page({
  data: {
    tab: "menu",
    category: "all",
    search: "",
    apiOrigin,
    catalog: emptyCatalog,
    categoryGroups: [],
    products: [],
    profile: null,
    loading: true,
    busy: false,
    error: "",
    cart: [],
    lines: [],
    cartQty: {},
    cartOpen: false,
    total: 0,
    quantity: 0,
    orders: [],
    entries: [],
    wall: "wish",
    wallText: "",
    events: [],
    orderFilter: "all",
    nickname: "",
    avatarUrl: "",
    needProfile: false,
    demo: coupleConfig.demoMode,
    // 定制（杯型 / 奶类 / 冰度 / 糖度 / 小料）
    customOpen: false,
    custom: null,
    customToppings: [],
    customExtra: 0,
    customUnit: 0,
    // 开发者工具旧版本不支持 input type="nickname"，会报属性类型非法
    isDevtools: false,
    hits: [],
    combo: 0,
    damage: 0,
    hitting: false,
    shake: false,
    tabs: [
      { id: "menu", name: "点单", mark: "点" },
      { id: "wall", name: "留言墙", mark: "墙" },
      { id: "orders", name: "订单", mark: "单" },
      { id: "me", name: "我的", mark: "我" },
    ],
  },
  onLoad() {
    try {
      const info = wx.getDeviceInfo ? wx.getDeviceInfo() : wx.getSystemInfoSync();
      this.setData({ isDevtools: info.platform === "devtools" });
    } catch (e) {}
    this.uid = wx.getStorageSync("shop-user") || "";
    this.restoreCart();
    this.networkHandler = (r) => {
      if (r.isConnected) this.load();
      else this.setData({ error: "网络暂时断开，订单内容已保留。" });
    };
    wx.onNetworkStatusChange(this.networkHandler);
  },
  onShow() {
    if (wx.getStorageSync("shop-order-done")) {
      wx.removeStorageSync("shop-order-done");
      this.setData({ tab: "orders" });
    }
    this.restoreCart();
    this.load();
  },
  onUnload() {
    wx.offNetworkStatusChange(this.networkHandler);
  },
  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh());
  },
  restoreCart() {
    const saved = wx.getStorageSync(`shop-cart-${this.uid}`);
    // 老版本把购物车存成 { 商品id: 数量 }，格式不同，直接重置
    this.setData({ cart: Array.isArray(saved) ? saved : [] });
  },
  saveCart(cart) {
    this.setData({ cart });
    wx.setStorageSync(`shop-cart-${this.uid}`, cart);
    wx.removeStorageSync(`shop-pending-${this.uid}`);
    this.derive();
  },
  async load() {
    this.setData({ loading: true, error: "" });
    try {
      const catalog = await api("catalog");
      let profile = null;
      if (this.uid) profile = await api(`profile?userId=${encodeURIComponent(this.uid)}`);
      this.setData({
        catalog,
        profile,
        nickname: profile ? profile.name : "",
        avatarUrl: profile && profile.avatar ? resolveAvatar(profile.avatar) : "",
        needProfile: !!profile && (!profile.avatar || profile.name === "微信用户"),
        demo: coupleConfig.demoMode && catalog.demo,
      });
      // 首次进店默认停在第一个品牌，避免一上来铺 150 多款商品
      if (!this.categoryInit && catalog.categories && catalog.categories.length) {
        this.categoryInit = true;
        if (this.data.category === "all")
          this.setData({ category: catalog.categories[0].id });
      }
      this.derive();
    } catch (e) {
      this.setData({ error: e.message });
    } finally {
      this.setData({ loading: false });
    }
  },
  derive() {
    const { catalog, cart, category, search, profile, orderFilter, wall } = this.data;
    const productMap = {};
    (catalog.products || []).forEach((p) => (productMap[p.id] = p));
    const categoryMap = {};
    (catalog.categories || []).forEach((c) => (categoryMap[c.id] = c));

    const cartQty = {};
    let total = 0,
      quantity = 0;
    const lines = (cart || [])
      .map((line) => {
        const product = productMap[line.productId];
        if (!product) return null;
        const brand = categoryMap[product.categoryId] || {};
        const size = sizeOf(product, line.size);
        const milk = ((brand.milks || []).find((m) => m.id === line.milkId)) || null;
        const toppings = (line.toppingIds || [])
          .map((id) => (brand.toppings || []).find((t) => t.id === id))
          .filter(Boolean)
          .map((t) => ({ id: t.id, name: t.name, price: t.price }));
        const extra = toppings.reduce((n, t) => n + t.price, 0);
        const unit = size.price + (milk ? milk.price : 0) + extra;
        total += unit * line.quantity;
        quantity += line.quantity;
        cartQty[product.id] = (cartQty[product.id] || 0) + line.quantity;
        return {
          ...line,
          product,
          size,
          milk,
          toppings,
          unit,
          extra,
          spec: [
            size.name,
            milk ? milk.name : "",
            line.ice,
            line.sugar,
            toppings.map((t) => t.name).join("·"),
          ]
            .filter(Boolean)
            .join(" / "),
          lineTotal: unit * line.quantity,
        };
      })
      .filter(Boolean);

    const groups = [];
    (catalog.categories || []).forEach((c) => {
      const key = c.group === "coffee" ? "coffee" : "tea";
      let group = groups.find((g) => g.key === key);
      if (!group) {
        group = { key, name: key === "coffee" ? "咖啡品牌" : "茶饮品牌", items: [] };
        groups.push(group);
      }
      group.items.push(c);
    });
    groups.sort((a, b) => (a.key === "coffee" ? -1 : 1));

    this.setData({
      categoryGroups: groups,
      lines,
      cartQty,
      total,
      quantity,
      products: (catalog.products || [])
        .filter(
          (p) =>
            (category === "all" || p.categoryId === category) &&
            (!search || `${p.name}${p.subtitle}`.includes(search)),
        )
        .map((p) => ({
          ...p,
          quantity: cartQty[p.id] || 0,
          sizeHint: p.priceVenti > 0 ? "中杯 / 大杯 / 超大杯" : "中杯 / 大杯",
        })),
      orders: (profile ? profile.orders : [])
        .filter((o) => orderFilter === "all" || o.status === orderFilter)
        .map((o) => ({
          ...o,
          label: statuses[o.status],
          date: date(o.createdAt),
          canCancel: ["pending", "accepted"].includes(o.status),
          shortId: o.id.slice(0, 8),
        })),
      entries: (profile ? profile.entries : [])
        .filter((e) => e.kind === wall)
        .map((e) => ({
          ...e,
          date: date(e.createdAt),
          hearted: e.reactions.includes(this.uid),
          displayName: e.mine ? "我" : e.author,
        })),
      events: (profile ? profile.events : []).map((e) => ({
        ...e,
        date: date(e.createdAt),
        deltaText:
          e.delta === undefined ? "" : `${e.delta > 0 ? "+" : ""}${e.delta} 积分`,
      })),
      orderCount: profile ? profile.orders.length : 0,
    });
  },
  async run(fn, message) {
    if (this.data.busy) return;
    this.setData({ busy: true });
    try {
      await fn();
      if (message) wx.showToast({ title: message, icon: "none" });
      await this.load();
    } catch (e) {
      wx.showToast({ title: e.message, icon: "none", duration: 3000 });
    } finally {
      this.setData({ busy: false });
    }
  },
  switchTab(e) {
    this.setData({ tab: e.currentTarget.dataset.tab, cartOpen: false });
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },
  selectCategory(e) {
    this.setData({ category: e.currentTarget.dataset.id });
    this.derive();
  },
  input(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
    if (e.currentTarget.dataset.field === "search") this.derive();
  },
  // 微信一键登录
  enter() {
    this.run(async () => {
      const u = await login();
      this.uid = u.id;
      wx.setStorageSync("shop-user", u.id);
      this.restoreCart();
    }, "欢迎光临");
  },
  // 微信头像授权
  onChooseAvatar(e) {
    const url = e.detail.avatarUrl;
    if (!url || !this.uid) return;
    this.setData({ busy: true });
    uploadAvatar(this.uid, url)
      .then((u) => {
        this.setData({
          avatarUrl: resolveAvatar(u.avatar),
          needProfile: false,
          busy: false,
        });
        wx.showToast({ title: "头像已更新", icon: "none" });
      })
      .catch((err) => {
        this.setData({ busy: false });
        wx.showToast({ title: err.message, icon: "none" });
      });
  },
  // 微信昵称填写
  saveNickname() {
    const name = (this.data.nickname || "").trim();
    if (!name) {
      wx.showToast({ title: "请填写昵称", icon: "none" });
      return;
    }
    if (name === "微信用户") return;
    this.run(() => api(`profile/${this.uid}`, "POST", { name }), "昵称已保存");
  },

  // ---------- 定制 ----------
  customize(e) {
    if (!this.data.profile) {
      this.setData({ tab: "me" });
      wx.showToast({ title: "请先登录", icon: "none" });
      return;
    }
    const product = (this.data.catalog.products || []).find(
      (p) => p.id === e.currentTarget.dataset.id,
    );
    if (!product) return;
    this.openCustom(product);
  },
  openCustom(product) {
    const iced = product.iced !== false;
    const iceOptions = this.data.catalog.ice || emptyCatalog.ice;
    const sugarOptions = this.data.catalog.sugar || emptyCatalog.sugar;
    const left = Math.min(product.stock, product.limit) - (this.data.cartQty[product.id] || 0);
    if (product.stock <= 0 || left <= 0) {
      wx.showToast({ title: "已到余量或每日限购数量", icon: "none" });
      return;
    }
    const brand = (this.data.catalog.categories || []).find(
      (c) => c.id === product.categoryId,
    ) || {};
    // 奶类 / 小料都是品牌配置 + 单品勾选，两个条件都满足才出现
    const milks = (brand.milks || []).filter(
      (m) =>
        m.active !== false &&
        (!Array.isArray(product.milkIds) || product.milkIds.includes(m.id)),
    );
    const toppings = (brand.toppings || [])
      .filter(
        (t) =>
          t.active !== false &&
          (!Array.isArray(product.toppingIds) || product.toppingIds.includes(t.id)),
      )
      .map((t) => ({ ...t, on: false }));
    const custom = {
      product,
      brandName: brand.name || "",
      sizes: sizesOf(product),
      size: "medium",
      milks,
      milkId: milks.length ? milks[0].id : "",
      toppings,
      iced,
      ice: iced ? iceOptions[0] : "",
      sugar: iced ? sugarOptions[0] : "",
      quantity: 1,
      left,
    };
    this.setData({
      customOpen: true,
      custom,
      customToppings: [],
      cartOpen: false,
    });
    this.syncCustom();
  },
  syncCustom() {
    const { custom, customToppings } = this.data;
    if (!custom) return;
    const size = custom.sizes.find((s) => s.id === custom.size) || custom.sizes[0];
    const milk = custom.milks.find((m) => m.id === custom.milkId) || null;
    const extra = customToppings.reduce((n, id) => {
      const t = (custom.toppings || []).find((x) => x.id === id);
      return n + (t ? Number(t.price) || 0 : 0);
    }, 0);
    this.setData({
      customExtra: extra,
      customUnit: size.price + (milk ? milk.price : 0) + extra,
    });
  },
  pickSize(e) {
    this.setData({ "custom.size": e.currentTarget.dataset.id });
    this.syncCustom();
  },
  pickMilk(e) {
    this.setData({ "custom.milkId": e.currentTarget.dataset.id });
    this.syncCustom();
  },
  pickIce(e) {
    this.setData({ "custom.ice": e.currentTarget.dataset.value });
  },
  pickSugar(e) {
    this.setData({ "custom.sugar": e.currentTarget.dataset.value });
  },
  toggleTopping(e) {
    const id = e.currentTarget.dataset.id;
    const list = this.data.customToppings.slice();
    const at = list.indexOf(id);
    if (at >= 0) list.splice(at, 1);
    else {
      if (list.length >= 4) {
        wx.showToast({ title: "最多选 4 种小料", icon: "none" });
        return;
      }
      list.push(id);
    }
    this.setData({
      customToppings: list,
      "custom.toppings": (this.data.custom.toppings || []).map((t) =>
        t.id === id ? { ...t, on: !t.on } : t,
      ),
    });
    this.syncCustom();
  },
  customQty(e) {
    const delta = Number(e.currentTarget.dataset.delta);
    const custom = this.data.custom;
    if (!custom) return;
    const next = custom.quantity + delta;
    if (next < 1) {
      this.closeCustom();
      return;
    }
    if (next > custom.left) {
      wx.showToast({ title: "已到余量或每日限购数量", icon: "none" });
      return;
    }
    this.setData({ "custom.quantity": next });
  },
  closeCustom() {
    this.setData({ customOpen: false, custom: null, customToppings: [] });
  },
  noop() {},
  confirmCustom() {
    const { custom, customToppings, cart } = this.data;
    if (!custom) return;
    const toppingIds = customToppings.slice().sort();
    const key = `${custom.product.id}#${custom.size}#${custom.milkId}#${custom.ice}#${custom.sugar}#${toppingIds.join(",")}`;
    const next = cart.slice();
    const found = next.find((line) => line.key === key);
    if (found) found.quantity += custom.quantity;
    else
      next.push({
        key,
        productId: custom.product.id,
        size: custom.size,
        milkId: custom.milkId,
        ice: custom.ice,
        sugar: custom.sugar,
        toppingIds,
        quantity: custom.quantity,
      });
    this.saveCart(next);
    this.closeCustom();
    wx.showToast({ title: "已加入订单", icon: "none" });
    wx.vibrateShort({ type: "light" });
  },

  // ---------- 购物车 ----------
  toggleCart() {
    if (!this.data.lines.length) return;
    this.setData({ cartOpen: !this.data.cartOpen });
  },
  lineQty(e) {
    const { key, delta } = e.currentTarget.dataset;
    const line = this.data.cart.find((l) => l.key === key);
    if (!line) return;
    if (Number(delta) > 0) {
      const product = (this.data.catalog.products || []).find((p) => p.id === line.productId);
      const cap = product ? Math.min(product.stock, product.limit) : 99;
      if ((this.data.cartQty[line.productId] || 0) >= cap) {
        wx.showToast({ title: "已到余量或每日限购数量", icon: "none" });
        return;
      }
    }
    const next = this.data.cart
      .map((l) => (l.key === key ? { ...l, quantity: l.quantity + Number(delta) } : l))
      .filter((l) => l.quantity > 0);
    this.saveCart(next);
  },
  removeLine(e) {
    const key = e.currentTarget.dataset.key;
    this.saveCart(this.data.cart.filter((line) => line.key !== key));
  },
  clearCart() {
    wx.showModal({
      title: "清空已选？",
      success: (r) => {
        if (r.confirm) this.saveCart([]);
      },
    });
  },
  checkout() {
    if (!this.data.quantity) return;
    if (!this.data.profile) {
      this.setData({ tab: "me" });
      wx.showToast({ title: "请先登录", icon: "none" });
      return;
    }
    if (this.data.needProfile) {
      this.setData({ tab: "me" });
      wx.showToast({ title: "请先授权头像和昵称", icon: "none" });
      return;
    }
    wx.navigateTo({ url: "/pages/couple/checkout/index" });
  },
  claim() {
    this.run(() => api(`claim/${this.uid}`, "POST"), "签到成功");
  },
  filterOrders(e) {
    this.setData({ orderFilter: e.currentTarget.dataset.id });
    this.derive();
  },
  orderAction(e) {
    const { id, action } = e.currentTarget.dataset;
    wx.showModal({
      title: "取消这个订单？",
      content: "积分和库存会原数退回。",
      success: (r) => {
        if (r.confirm)
          this.run(
            () => api(`orders/${this.uid}/${id}`, "POST", { action }),
            "订单已取消",
          );
      },
    });
  },
  // 出气筒沙包：随机伤害 + 暴击
  punch() {
    const now = Date.now();
    this.combo = now - (this.lastHit || 0) < 900 ? (this.combo || 0) + 1 : 1;
    this.lastHit = now;
    const crit = Math.random() < 0.18;
    const base = 5 + Math.floor(Math.random() * 9);
    const dmg = crit ? base * 3 : base;
    this.hitSeq = (this.hitSeq || 0) + 1;
    const hit = {
      id: this.hitSeq,
      text: crit ? "-" + dmg + " 暴击!" : "-" + dmg,
      crit,
      x: 90 + Math.floor(Math.random() * 300),
      y: 130 + Math.floor(Math.random() * 220),
    };
    this.setData({
      hits: this.data.hits.concat(hit),
      combo: this.combo,
      damage: this.data.damage + dmg,
      hitting: true,
      shake: crit,
    });
    clearTimeout(this.bagTimer);
    this.bagTimer = setTimeout(() => this.setData({ hitting: false, shake: false }), 320);
    setTimeout(() => {
      this.setData({ hits: this.data.hits.filter((h) => h.id !== hit.id) });
    }, 900);
    if (crit) wx.vibrateShort({ type: "heavy" });
    else wx.vibrateShort({ type: "light" });
  },
  resetPunch() {
    this.setData({ hits: [], combo: 0, damage: 0 });
    this.combo = 0;
    this.lastHit = 0;
  },
  selectWall(e) {
    this.setData({ wall: e.currentTarget.dataset.id });
    this.derive();
  },
  sendEntry() {
    if (!this.data.wallText.trim()) return;
    this.run(
      async () => {
        await api(`entries/${this.uid}`, "POST", {
          kind: this.data.wall,
          text: this.data.wallText,
        });
        this.setData({ wallText: "" });
      },
      this.data.wall === "vent" ? "先放在这里" : "便笺已留在墙上",
    );
  },
  entryAction(e) {
    const { id, action } = e.currentTarget.dataset;
    if (action === "delete") {
      wx.showModal({
        title: "删除这张便笺？",
        success: (r) => {
          if (r.confirm)
            this.run(() => api(`entries/${this.uid}/${id}`, "POST", { action }));
        },
      });
      return;
    }
    this.run(() => api(`entries/${this.uid}/${id}`, "POST", { action }));
  },
  openAdmin() {
    wx.navigateTo({ url: "/pages/admin/index" });
  },
  copyId(e) {
    wx.setClipboardData({ data: e.currentTarget.dataset.id });
  },
});
