import { api, date, statuses } from "../../services/couple";

const ARTS = [
  { id: "tea", name: "茶杯" },
  { id: "flower", name: "花枝" },
  { id: "bowl", name: "碗碟" },
  { id: "garden", name: "庭院" },
  { id: "hug", name: "拥抱" },
  { id: "letter", name: "信件" },
  { id: "moon", name: "月亮" },
  { id: "movie", name: "电影" },
];

Page({
  data: {
    loading: false,
    authed: false,
    adminKey: "",
    error: "",
    tab: "orders",
    tabs: [
      { id: "orders", name: "订单" },
      { id: "products", name: "商品" },
      { id: "entries", name: "留言" },
      { id: "settings", name: "设置" },
    ],
    // 订单
    filter: "pending",
    orderTabs: [
      { id: "pending", name: "待接单" },
      { id: "accepted", name: "制作中" },
      { id: "completed", name: "已完成" },
      { id: "all", name: "全部" },
    ],
    orders: [],
    stats: { orders: 0, pending: 0, completed: 0 },
    // 数据
    products: [],
    categories: [],
    toppings: [],
    entries: [],
    config: null,
    entryKind: "all",
    entryKinds: [
      { id: "all", name: "全部" },
      { id: "wish", name: "许愿" },
      { id: "blessing", name: "祈福" },
      { id: "vent", name: "出气筒" },
    ],
    // 表单
    formOpen: false,
    formType: "",
    formTitle: "",
    form: {},
    arts: ARTS,
    artIndex: 0,
    catIndex: 0,
    settings: { name: "", announcement: "", dailyCoins: 0, initialCoins: 0, maintenance: false, ice: "", sugar: "", adminKey: "" },
  },
  onLoad() {
    const key = wx.getStorageSync("shop-admin-key");
    if (key) {
      this.setData({ adminKey: key, authed: true });
      this.load();
    }
  },
  onPullDownRefresh() {
    this.load();
    wx.stopPullDownRefresh();
  },
  input(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },
  onField(e) {
    this.setData({ [`form.${e.currentTarget.dataset.field}`]: e.detail.value });
  },
  onSwitch(e) {
    this.setData({ [`form.${e.currentTarget.dataset.field}`]: e.detail.value });
  },
  onSetting(e) {
    const { field } = e.currentTarget.dataset;
    this.setData({ [`settings.${field}`]: e.detail.value });
  },
  auth() {
    const key = (this.data.adminKey || "").trim();
    if (!key) return;
    this.setData({ loading: true, error: "" });
    api(`admin?adminKey=${encodeURIComponent(key)}`)
      .then((data) => {
        wx.setStorageSync("shop-admin-key", key);
        this.setData({ authed: true, loading: false });
        this.apply(data);
      })
      .catch((e) => this.setData({ loading: false, error: e.message }));
  },
  load() {
    if (!this.data.authed) return;
    this.setData({ loading: true, error: "" });
    api(`admin?adminKey=${encodeURIComponent(this.data.adminKey)}`)
      .then((data) => {
        this.setData({ loading: false });
        this.apply(data);
      })
      .catch((e) => {
        this.setData({ loading: false, authed: false, error: e.message });
      });
  },
  apply(data) {
    this.raw = data;
    const categories = data.categories || [];
    const products = (data.products || [])
      .slice()
      .sort((a, b) => (a.sort || 0) - (b.sort || 0))
      .map((p) => ({
        ...p,
        categoryName:
          (categories.find((c) => c.id === p.categoryId) || {}).name || "未分类",
        specText: p.iced === false ? "无冰糖选项" : "可选冰度糖度",
      }));
    const toppings = (data.toppings || [])
      .slice()
      .sort((a, b) => (a.sort || 0) - (b.sort || 0));
    this.setData({
      categories,
      products,
      toppings,
      config: data.config || null,
      settings: {
        name: (data.config && data.config.name) || "",
        announcement: (data.config && data.config.announcement) || "",
        dailyCoins: (data.config && data.config.dailyCoins) || 0,
        initialCoins: (data.config && data.config.initialCoins) || 0,
        maintenance: !!(data.config && data.config.maintenance),
        ice: ((data.config && data.config.ice) || []).join("、"),
        sugar: ((data.config && data.config.sugar) || []).join("、"),
        adminKey: "",
      },
      stats: data.stats || { orders: 0, pending: 0, completed: 0 },
    });
    this.rawEntries = data.entries || [];
    this.renderOrders();
    this.renderEntries();
  },
  renderEntries() {
    const kind = this.data.entryKind;
    this.setData({
      entries: (this.rawEntries || [])
        .filter((e) => kind === "all" || e.kind === kind)
        .map((e) => ({
          ...e,
          date: date(e.createdAt),
          kindLabel: e.kindLabel || e.kind,
        })),
    });
  },
  renderOrders() {
    const filter = this.data.filter;
    const all = (this.raw && this.raw.orders) || [];
    this.setData({
      orders: all
        .filter((o) => filter === "all" || o.status === filter)
        .map((o) => ({
          ...o,
          label: statuses[o.status],
          date: date(o.createdAt),
          shortId: o.id.slice(0, 8),
          canAccept: o.status === "pending",
          canComplete: o.status === "accepted",
          canCancel: ["pending", "accepted"].includes(o.status),
        })),
    });
  },
  selectTab(e) {
    this.setData({ tab: e.currentTarget.dataset.id, formOpen: false });
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },
  selectFilter(e) {
    this.setData({ filter: e.currentTarget.dataset.id });
    this.renderOrders();
  },
  selectEntryKind(e) {
    this.setData({ entryKind: e.currentTarget.dataset.id });
    this.renderEntries();
  },
  // ---------- 订单 ----------
  action(e) {
    const { id, action } = e.currentTarget.dataset;
    const label = action === "accept" ? "接单" : action === "complete" ? "标记完成" : "取消并退款";
    wx.showModal({
      title: `确认${label}？`,
      success: (r) => {
        if (!r.confirm) return;
        this.setData({ loading: true });
        api(`admin/orders/${id}`, "POST", { action, adminKey: this.data.adminKey })
          .then(() => {
            wx.showToast({ title: "已更新", icon: "none" });
            this.load();
          })
          .catch((err) => {
            this.setData({ loading: false });
            wx.showToast({ title: err.message, icon: "none" });
          });
      },
    });
  },
  copyId(e) {
    wx.setClipboardData({ data: e.currentTarget.dataset.id });
  },
  // ---------- 表单 ----------
  openProduct(e) {
    const id = e.currentTarget.dataset.id;
    const old = id ? this.data.products.find((p) => p.id === id) : null;
    const categories = this.data.categories;
    const form = old
      ? { ...old }
      : {
          id: "",
          categoryId: categories.length ? categories[0].id : "",
          name: "",
          subtitle: "",
          description: "",
          price: 12,
          stock: 99,
          limit: 5,
          tag: "",
          sort: this.data.products.length + 1,
          art: "tea",
          iced: true,
          active: true,
        };
    this.setData({
      formOpen: true,
      formType: "products",
      formTitle: old ? "编辑商品" : "新增商品",
      form,
      artIndex: Math.max(0, ARTS.findIndex((a) => a.id === form.art)),
      catIndex: Math.max(0, categories.findIndex((c) => c.id === form.categoryId)),
    });
  },
  openCategory(e) {
    const id = e.currentTarget.dataset.id;
    const old = id ? this.data.categories.find((c) => c.id === id) : null;
    this.setData({
      formOpen: true,
      formType: "categories",
      formTitle: old ? "编辑分类" : "新增分类",
      form: old
        ? { ...old }
        : { id: "", name: "", subtitle: "", sort: this.data.categories.length + 1, active: true },
    });
  },
  openTopping(e) {
    const id = e.currentTarget.dataset.id;
    const old = id ? this.data.toppings.find((t) => t.id === id) : null;
    this.setData({
      formOpen: true,
      formType: "toppings",
      formTitle: old ? "编辑小料" : "新增小料",
      form: old
        ? { ...old }
        : { id: "", name: "", price: 2, sort: this.data.toppings.length + 1, active: true },
    });
  },
  closeForm() {
    this.setData({ formOpen: false, formType: "", form: {} });
  },
  noop() {},
  pickArt(e) {
    const art = ARTS[Number(e.detail.value)];
    this.setData({ artIndex: Number(e.detail.value), "form.art": art.id });
  },
  pickCategory(e) {
    const cat = this.data.categories[Number(e.detail.value)];
    if (cat) this.setData({ catIndex: Number(e.detail.value), "form.categoryId": cat.id });
  },
  saveForm() {
    const { formType, form } = this.data;
    if (!form || this.data.loading) return;
    if (!String(form.name || "").trim()) {
      wx.showToast({ title: "请填写名称", icon: "none" });
      return;
    }
    const path =
      formType === "products" && !form.categoryId
        ? null
        : `admin/${formType}/${form.id || "new"}`;
    if (!path) {
      wx.showToast({ title: "请先选择分类", icon: "none" });
      return;
    }
    this.setData({ loading: true });
    api(path, "POST", { ...form, adminKey: this.data.adminKey })
      .then(() => {
        wx.showToast({ title: "已保存", icon: "none" });
        this.closeForm();
        this.load();
      })
      .catch((err) => {
        this.setData({ loading: false });
        wx.showToast({ title: err.message, icon: "none" });
      });
  },
  removeEntity(e) {
    const { kind, id, name } = e.currentTarget.dataset;
    wx.showModal({
      title: `删除「${name}」？`,
      content: "删除后不可恢复，已下单的记录不受影响。",
      success: (r) => {
        if (!r.confirm) return;
        this.setData({ loading: true });
        api(`admin/${kind}/${id}`, "POST", { action: "delete", adminKey: this.data.adminKey })
          .then(() => {
            wx.showToast({ title: "已删除", icon: "none" });
            this.closeForm();
            this.load();
          })
          .catch((err) => {
            this.setData({ loading: false });
            wx.showToast({ title: err.message, icon: "none" });
          });
      },
    });
  },
  removeEntry(e) {
    const { id } = e.currentTarget.dataset;
    wx.showModal({
      title: "删除这条留言？",
      success: (r) => {
        if (!r.confirm) return;
        this.setData({ loading: true });
        api(`admin/entries/${id}`, "POST", { action: "delete", adminKey: this.data.adminKey })
          .then(() => {
            wx.showToast({ title: "已删除", icon: "none" });
            this.load();
          })
          .catch((err) => {
            this.setData({ loading: false });
            wx.showToast({ title: err.message, icon: "none" });
          });
      },
    });
  },
  saveSettings() {
    if (this.data.loading) return;
    const s = this.data.settings;
    const patch = String(s.adminKey || "").trim();
    const body = {
      name: s.name,
      announcement: s.announcement,
      dailyCoins: s.dailyCoins,
      initialCoins: s.initialCoins,
      maintenance: s.maintenance,
      ice: s.ice,
      sugar: s.sugar,
      adminKey: this.data.adminKey,
    };
    if (patch) body.newAdminKey = patch;
    this.setData({ loading: true });
    api("admin/config/state", "POST", body)
      .then(() => {
        if (patch) {
          wx.setStorageSync("shop-admin-key", patch);
          this.setData({ adminKey: patch });
        }
        wx.showToast({ title: "设置已保存", icon: "none" });
        this.load();
      })
      .catch((err) => {
        this.setData({ loading: false });
        wx.showToast({ title: err.message, icon: "none" });
      });
  },
  logout() {
    wx.removeStorageSync("shop-admin-key");
    this.raw = null;
    this.setData({
      authed: false,
      orders: [],
      products: [],
      toppings: [],
      entries: [],
      adminKey: "",
      error: "",
      tab: "orders",
      formOpen: false,
    });
  },
});
