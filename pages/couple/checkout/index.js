import { api, uuid } from "../../../services/couple";
Page({
  data: {
    loading: true,
    busy: false,
    error: "",
    lines: [],
    total: 0,
    profile: null,
    note: "",
  },
  onLoad() {
    this.uid = wx.getStorageSync("shop-user");
    this.load();
  },
  async load() {
    this.setData({ loading: true, error: "" });
    try {
      const [catalog, profile] = await Promise.all([
        api("catalog"),
        api(`profile?userId=${encodeURIComponent(this.uid)}`),
      ]);
      const cart = wx.getStorageSync(`shop-cart-${this.uid}`) || {};
      const pending = wx.getStorageSync(`shop-pending-${this.uid}`);
      this.requestId = pending ? pending.requestId : uuid();
      this.cart = cart;
      const lines = Object.keys(cart).map((id) => ({
        product: catalog.products.find((p) => p.id === id),
        quantity: cart[id],
      }));
      if (lines.some((l) => !l.product))
        throw new Error("有商品已下架，请返回菜单重新选择");
      const total = lines.reduce((n, l) => n + l.product.price * l.quantity, 0);
      this.setData({
        lines,
        total,
        profile,
        note: pending ? pending.note : "",
      });
    } catch (e) {
      this.setData({ error: e.message });
    } finally {
      this.setData({ loading: false });
    }
  },
  input(e) {
    this.setData({ note: e.detail.value });
    this.requestId = uuid();
    wx.removeStorageSync(`shop-pending-${this.uid}`);
  },
  async submit() {
    if (this.data.busy || !this.data.lines.length) return;
    this.setData({ busy: true, error: "" });
    const body = {
      requestId: this.requestId,
      note: this.data.note,
      items: this.data.lines.map((l) => ({
        productId: l.product.id,
        quantity: l.quantity,
      })),
    };
    wx.setStorageSync(`shop-pending-${this.uid}`, body);
    try {
      await api(`orders/${this.uid}`, "POST", body);
      wx.removeStorageSync(`shop-pending-${this.uid}`);
      wx.removeStorageSync(`shop-cart-${this.uid}`);
      wx.setStorageSync("shop-order-done", true);
      wx.showToast({ title: "下单成功", icon: "success" });
      wx.navigateBack();
    } catch (e) {
      this.setData({ error: e.message });
    } finally {
      this.setData({ busy: false });
    }
  },
});
