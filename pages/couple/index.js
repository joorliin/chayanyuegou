import { api, login, date, statuses } from "../../services/couple";
import { coupleConfig } from "../../config/couple";
Page({
  data: {
    tab: "menu",
    category: "all",
    search: "",
    catalog: {
      products: [],
      categories: [],
      config: {
        name: "茶颜悦狗",
        announcement: "今日小馆营业中，偏爱只为你供应。",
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
    wall: "wish",
    wallText: "",
    entries: [],
    orders: [],
    coupons: [],
    events: [],
    orderFilter: "all",
    couponFilter: "available",
    invite: "",
    nickname: "",
    ventCount: 0,
    demo: coupleConfig.demoMode,
    detail: null,
    tabs: [
      { id: "menu", name: "点一份偏爱", mark: "茶" },
      { id: "together", name: "两个人的事", mark: "愿" },
      { id: "orders", name: "心意订单", mark: "笺" },
      { id: "me", name: "我的小馆", mark: "我" },
    ],
  },
  onLoad() {
    this.uid = wx.getStorageSync("tea-user") || "";
    this.restoreCart();
    this.networkHandler = (r) => {
      if (r.isConnected) this.load();
      else this.setData({ error: "网络暂时断开，已保留心意单。连接后再试。" });
    };
    wx.onNetworkStatusChange(this.networkHandler);
  },
  onShow() {
    if (wx.getStorageSync("tea-order-done")) {
      wx.removeStorageSync("tea-order-done");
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
    this.setData({ cart: wx.getStorageSync(`tea-cart-${this.uid}`) || {} });
  },
  async load() {
    this.setData({ loading: true, error: "" });
    try {
      const catalog = await api("catalog");
      let profile = null;
      if (this.uid)
        profile = await api(`profile?userId=${encodeURIComponent(this.uid)}`);
      this.setData({
        catalog,
        profile,
        nickname: profile ? profile.name : "",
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
    const {
      catalog,
      cart,
      category,
      search,
      profile,
      wall,
      orderFilter,
      couponFilter,
    } = this.data;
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
          mine: o.userId === this.uid,
          canCancel: ["pending", "accepted"].includes(o.status),
          canAccept: o.partnerId === this.uid && o.status === "pending",
          canComplete: o.partnerId === this.uid && o.status === "accepted",
          shortId: o.id.slice(0, 8),
        })),
      coupons: (profile ? profile.coupons : [])
        .filter((c) => c.status === couponFilter)
        .map((c) => ({
          ...c,
          label: statuses[c.status],
          date: date(c.createdAt),
        })),
      entries: (profile ? profile.entries : [])
        .filter((e) => e.kind === wall)
        .map((e) => ({
          ...e,
          mine: e.userId === this.uid,
          hearted: e.reactions.includes(this.uid),
          date: date(e.createdAt),
        })),
      events: (profile ? profile.events : []).map((e) => ({
        ...e,
        date: date(e.createdAt),
        deltaText:
          e.delta === undefined ? "" : `${e.delta > 0 ? "+" : ""}${e.delta} 币`,
      })),
      couponCount: profile
        ? profile.coupons.filter((c) => c.status === "available").length
        : 0,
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
  enter() {
    this.run(async () => {
      const u = await login();
      this.uid = u.id;
      wx.setStorageSync("tea-user", u.id);
      this.restoreCart();
    }, "欢迎入座小馆");
  },
  switchRole() {
    this.run(async () => {
      const u = await login(this.uid === "demo-a" ? "demo-b" : "demo-a");
      this.uid = u.id;
      wx.setStorageSync("tea-user", u.id);
      this.restoreCart();
    }, "已切换到另一半");
  },
  add(e) {
    if (!this.data.profile) {
      this.setData({ tab: "me" });
      wx.showToast({ title: "先入座，再送出心意", icon: "none" });
      return;
    }
    const { id, delta } = e.currentTarget.dataset;
    const p = this.data.catalog.products.find((p) => p.id === id);
    if (!p) return;
    const cart = { ...this.data.cart };
    const n = (cart[id] || 0) + Number(delta);
    if (n > Math.min(p.stock, p.limit)) {
      wx.showToast({ title: "已到余量或每日限点数量", icon: "none" });
      return;
    }
    if (n <= 0) delete cart[id];
    else cart[id] = n;
    this.setData({ cart });
    wx.setStorageSync(`tea-cart-${this.uid}`, cart);
    wx.removeStorageSync(`tea-pending-${this.uid}`);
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
    if (!this.data.profile.partner) {
      this.setData({ tab: "me" });
      wx.showToast({ title: "请先绑定另一半", icon: "none" });
      return;
    }
    wx.navigateTo({ url: "/pages/couple/checkout/index" });
  },
  claim() {
    this.run(() => api(`claim/${this.uid}`, "POST"), "每日心意已收下");
  },
  pair() {
    this.run(
      () => api(`pair/${this.uid}`, "POST", { invite: this.data.invite }),
      "两人小馆开张啦",
    );
  },
  rename() {
    this.run(
      () => api(`profile/${this.uid}`, "POST", { name: this.data.nickname }),
      "昵称已更新",
    );
  },
  copyInvite() {
    wx.setClipboardData({ data: this.data.profile.invite });
  },
  filterOrders(e) {
    this.setData({ orderFilter: e.currentTarget.dataset.id });
    this.derive();
  },
  filterCoupons(e) {
    this.setData({ couponFilter: e.currentTarget.dataset.id });
    this.derive();
  },
  orderAction(e) {
    const { id, action } = e.currentTarget.dataset;
    const submit = () =>
      this.run(
        () => api(`orders/${this.uid}/${id}`, "POST", { action }),
        "心意状态已更新",
      );
    if (action === "cancel")
      wx.showModal({
        title: "取消这份心意？",
        content: "爱心币和余量会原数退回。",
        success: (r) => {
          if (r.confirm) submit();
        },
      });
    else submit();
  },
  redeem(e) {
    wx.showModal({
      title: "使用这张心意券？",
      content: "请和另一半约好时间，确认后标记为已使用。",
      success: (r) => {
        if (r.confirm)
          this.run(
            () =>
              api(`coupons/${this.uid}/${e.currentTarget.dataset.id}`, "POST"),
            "已使用心意券",
          );
      },
    });
  },
  selectWall(e) {
    this.setData({
      wall: e.currentTarget.dataset.id,
      wallText: "",
      tab: "together",
    });
    this.derive();
  },
  tapDog() {
    this.setData({ ventCount: this.data.ventCount + 1 });
    wx.vibrateShort({ type: "light" });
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
      this.data.wall === "vent" ? "烦恼先放在这里" : "便笺已留在墙上",
    );
  },
  entryAction(e) {
    this.run(() =>
      api(`entries/${this.uid}/${e.currentTarget.dataset.id}`, "POST", {
        action: e.currentTarget.dataset.action,
      }),
    );
  },
});
