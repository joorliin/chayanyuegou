import { api, date, statuses } from "../../services/couple";

Page({
  data: {
    loading: false,
    authed: false,
    adminKey: "",
    error: "",
    orders: [],
    stats: { orders: 0, pending: 0, completed: 0 },
    filter: "pending",
    tabs: [
      { id: "pending", name: "待接单" },
      { id: "accepted", name: "制作中" },
      { id: "completed", name: "已完成" },
      { id: "all", name: "全部" },
    ],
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
    this.statData = data.stats;
    this.render();
  },
  render() {
    const filter = this.data.filter;
    const all = (this.raw && this.raw.orders) || [];
    this.setData({
      stats: this.statData || { orders: 0, pending: 0, completed: 0 },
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
  selectFilter(e) {
    this.setData({ filter: e.currentTarget.dataset.id });
    this.render();
  },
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
  logout() {
    wx.removeStorageSync("shop-admin-key");
    this.raw = null;
    this.statData = null;
    this.setData({ authed: false, orders: [], adminKey: "", error: "" });
  },
});
