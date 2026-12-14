import { api, login, date, statuses, apiOrigin, uploadAvatar, resolveAvatar } from "../../services/couple";
import { coupleConfig } from "../../config/couple";

Page({
  data: {
    tab: "menu",
    category: "all",
    search: "",
    apiOrigin,
    catalog: {
      products: [],
      categories: [],
      config: {
        name: "茶颜小馆",
        announcement: "今日现煮，一杯一杯认真做。",
        dailyCoins: 20,
      },
    },
    products: [],
    profile: null,
    loading: true,
    busy: false,
    error: "",
    cart: {},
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
    detail: null,
    // 开发者工具旧版本不支持 input type="nickname"，会报属性类型非法
    isDevtools: false,
    hits: [],
    combo: 0,
    damage: 0,
    hitting: false,
    shake: false,
    tabs: [
      { id: "menu", name: "点单", mark: "茶" },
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
    this.setData({ cart: wx.getStorageSync(`shop-cart-${this.uid}`) || {} });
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
      this.derive();
    } catch (e) {
      this.setData({ error: e.message });
    } finally {
      this.setData({ loading: false });
    }
  },
  derive() {
    const { catalog, cart, category, search, profile, orderFilter, wall } = this.data;
    let total = 0,
      quantity = 0;
    catalog.products.forEach((p) => {
      total += p.price * (cart[p.id] || 0);
      quantity += cart[p.id] || 0;
    });
    this.setData({
      total,
      quantity,
      products: catalog.products
        .filter(
          (p) =>
            (category === "all" || p.categoryId === category) &&
            (!search || `${p.name}${p.subtitle}`.includes(search)),
        )
        .map((p) => ({ ...p, quantity: cart[p.id] || 0 })),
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
    this.setData({ tab: e.currentTarget.dataset.tab });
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
  add(e) {
    if (!this.data.profile) {
      this.setData({ tab: "me" });
      wx.showToast({ title: "请先登录", icon: "none" });
      return;
    }
    const { id, delta } = e.currentTarget.dataset;
    const p = this.data.catalog.products.find((p) => p.id === id);
    if (!p) return;
    const cart = { ...this.data.cart };
    const n = (cart[id] || 0) + Number(delta);
    if (n > Math.min(p.stock, p.limit)) {
      wx.showToast({ title: "已到余量或每日限购数量", icon: "none" });
      return;
    }
    if (n <= 0) delete cart[id];
    else cart[id] = n;
    this.setData({ cart });
    wx.setStorageSync(`shop-cart-${this.uid}`, cart);
    wx.removeStorageSync(`shop-pending-${this.uid}`);
    this.derive();
  },
  showDetail(e) {
    this.setData({
      detail: this.data.catalog.products.find(
        (p) => p.id === e.currentTarget.dataset.id,
      ),
    });
  },
  closeDetail() {
    this.setData({ detail: null });
  },
  noop() {},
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
