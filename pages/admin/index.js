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

const GROUPS = [
  { id: "coffee", name: "咖啡品牌" },
  { id: "tea", name: "茶饮品牌" },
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
    productGroups: [],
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
    groups: GROUPS,
    groupIndex: 1,
    milkText: "",
    toppingText: "",
    formMilks: [],
    formToppings: [],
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
    const categories = (data.categories || [])
      .slice()
      .sort((a, b) => (a.sort || 0) - (b.sort || 0))
      .map((c) => ({ ...c, milks: c.milks || [] }));
    const products = (data.products || [])
      .slice()
      .sort((a, b) => (a.sort || 0) - (b.sort || 0))
      .map((p) => {
        const brand = categories.find((c) => c.id === p.categoryId) || {};
        const sizeText = `中/大${Number(p.priceVenti) > 0 ? "/超大" : ""}杯`;
        const milkCount = Array.isArray(p.milkIds)
          ? p.milkIds.length
          : (brand.milks || []).length;
        const topCount = Array.isArray(p.toppingIds)
          ? p.toppingIds.length
          : (brand.toppings || []).length;
        return {
          ...p,
          categoryName: brand.name || "未分类",
          specText: `${sizeText} · 奶类 ${milkCount} · 小料 ${topCount}`,
        };
      });
    const toppings = (data.toppings || [])
      .slice()
      .sort((a, b) => (a.sort || 0) - (b.sort || 0));
    const productGroups = categories
      .map((c) => ({
        id: c.id,
        name: c.name,
        group: c.group,
        count: products.filter((p) => p.categoryId === c.id).length,
        items: products.filter((p) => p.categoryId === c.id),
      }))
      .filter((g) => g.count > 0);
    this.setData({
      categories,
      products,
      productGroups,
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
    const cat0 = categories[0] || {};
    let form;
    if (old) {
      form = {
        ...old,
        priceLarge: Number(old.priceLarge) || Number(old.price) + 4,
        priceVenti: Number(old.priceVenti) || 0,
      };
    } else {
      const base = 15;
      form = {
        id: "",
        categoryId: cat0.id || "",
        name: "",
        subtitle: "",
        description: "",
        price: base,
        priceLarge: base + 4,
        priceVenti: cat0.group === "coffee" ? base + 7 : 0,
        stock: 99,
        limit: 5,
        tag: "",
        sort: this.data.products.length + 1,
        art: "tea",
        iced: true,
        active: true,
        milkIds: (cat0.milks || []).map((m) => m.id),
        toppingIds: (cat0.toppings || []).map((t) => t.id),
      };
    }
    this.setData({
      formOpen: true,
      formType: "products",
      formTitle: old ? "编辑商品" : "新增商品",
      form,
      artIndex: Math.max(0, ARTS.findIndex((a) => a.id === form.art)),
      catIndex: Math.max(0, categories.findIndex((c) => c.id === form.categoryId)),
    });
    this.refreshOptions(form);
  },
  // 按当前商品的品牌，列出可勾选的奶类 / 小料
  refreshOptions(form) {
    const brand = this.data.categories.find((c) => c.id === form.categoryId) || {};
    const milkIds = Array.isArray(form.milkIds) ? form.milkIds : [];
    const toppingIds = Array.isArray(form.toppingIds) ? form.toppingIds : [];
    this.setData({
      formMilks: (brand.milks || [])
        .filter((m) => m.active !== false)
        .map((m) => ({ ...m, on: milkIds.includes(m.id) })),
      formToppings: (brand.toppings || [])
        .filter((t) => t.active !== false)
        .map((t) => ({ ...t, on: toppingIds.includes(t.id) })),
    });
  },
  toggleFormMilk(e) {
    const id = e.currentTarget.dataset.id;
    const list = this.data.formMilks.map((m) =>
      m.id === id ? { ...m, on: !m.on } : m,
    );
    this.setData({
      formMilks: list,
      "form.milkIds": list.filter((m) => m.on).map((m) => m.id),
    });
  },
  toggleFormTopping(e) {
    const id = e.currentTarget.dataset.id;
    const list = this.data.formToppings.map((t) =>
      t.id === id ? { ...t, on: !t.on } : t,
    );
    this.setData({
      formToppings: list,
      "form.toppingIds": list.filter((t) => t.on).map((t) => t.id),
    });
  },
  bulkMilk(e) {
    const all = e.currentTarget.dataset.mode === "all";
    const list = this.data.formMilks.map((m) => ({ ...m, on: all }));
    this.setData({
      formMilks: list,
      "form.milkIds": all ? list.map((m) => m.id) : [],
    });
  },
  bulkTopping(e) {
    const all = e.currentTarget.dataset.mode === "all";
    const list = this.data.formToppings.map((t) => ({ ...t, on: all }));
    this.setData({
      formToppings: list,
      "form.toppingIds": all ? list.map((t) => t.id) : [],
    });
  },
  openCategory(e) {
    const id = e.currentTarget.dataset.id;
    const old = id ? this.data.categories.find((c) => c.id === id) : null;
    const form = old
      ? { ...old }
      : { id: "", name: "", subtitle: "", group: "tea", sort: this.data.categories.length + 1, active: true, milks: [] };
    const fmt = (list) =>
      (list || [])
        .map((m) => (Number(m.price) ? `${m.name},${m.price}` : m.name))
        .join("\n");
    const milkText = fmt(form.milks);
    const toppingText = fmt(form.toppings);
    this.setData({
      formOpen: true,
      formType: "categories",
      formTitle: old ? "编辑品牌" : "新增品牌",
      form,
      groupIndex: Math.max(0, GROUPS.findIndex((g) => g.id === form.group)),
      milkText,
      toppingText,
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
    if (!cat) return;
    this.setData({ catIndex: Number(e.detail.value), "form.categoryId": cat.id });
    // 换品牌后，可选项按新品牌重算；已勾选且新品牌也有的保留
    const keptMilks = (this.data.form.milkIds || []).filter((id) =>
      (cat.milks || []).some((m) => m.id === id),
    );
    const keptToppings = (this.data.form.toppingIds || []).filter((id) =>
      (cat.toppings || []).some((t) => t.id === id),
    );
    this.setData({
      "form.milkIds": keptMilks.length
        ? keptMilks
        : (cat.milks || []).map((m) => m.id),
      "form.toppingIds": keptToppings.length
        ? keptToppings
        : (cat.toppings || []).map((t) => t.id),
    });
    this.refreshOptions({
      categoryId: cat.id,
      milkIds: keptMilks.length ? keptMilks : (cat.milks || []).map((m) => m.id),
      toppingIds: keptToppings.length
        ? keptToppings
        : (cat.toppings || []).map((t) => t.id),
    });
  },
  pickGroup(e) {
    const group = GROUPS[Number(e.detail.value)];
    this.setData({ groupIndex: Number(e.detail.value), "form.group": group.id });
  },
  milkInput(e) {
    this.setData({ milkText: e.detail.value });
  },
  toppingInput(e) {
    this.setData({ toppingText: e.detail.value });
  },
  // "名称,加价" 一行一个 → 选项数组（同名保留原 id）
  parseOptions(text, oldList, prefix) {
    return String(text || "")
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 12)
      .map((line, i) => {
        const [name, price] = line.split(/[,，\s]+/);
        const prev = (oldList || []).find((m) => m.name === name);
        return {
          id: prev ? prev.id : `${prefix}-${i + 1}`,
          name,
          price: Math.max(0, Number(price) || 0),
        };
      });
  },
  saveForm() {
    const { formType, form } = this.data;
    if (!form || this.data.loading) return;
    if (!String(form.name || "").trim()) {
      wx.showToast({ title: "请填写名称", icon: "none" });
      return;
    }
    if (formType === "products" && !form.categoryId) {
      wx.showToast({ title: "请先选择品牌分类", icon: "none" });
      return;
    }
    const body = { ...form, adminKey: this.data.adminKey };
    if (formType === "categories") {
      const old = this.data.categories.find((c) => c.id === form.id);
      const base = form.id || "new";
      body.milks = this.parseOptions(this.data.milkText, old && old.milks, `${base}-milk`);
      body.toppings = this.parseOptions(
        this.data.toppingText,
        old && old.toppings,
        `${base}-top`,
      );
    }
    this.setData({ loading: true });
    api(`admin/${formType}/${form.id || "new"}`, "POST", body)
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
      productGroups: [],
      toppings: [],
      entries: [],
      adminKey: "",
      error: "",
      tab: "orders",
      formOpen: false,
    });
  },
});
