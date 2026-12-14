import { api, uuid } from "../../../services/couple";

const sizeOf = (product, id) => {
  if (id === "venti" && product.priceVenti > 0)
    return { id: "venti", name: "超大杯", price: product.priceVenti };
  if (id === "large")
    return { id: "large", name: "大杯", price: product.priceLarge || product.price };
  return { id: "medium", name: "中杯", price: product.price };
};

Page({
  data: {
    loading: true,
    busy: false,
    error: "",
    lines: [],
    total: 0,
    profile: null,
    note: "",
    quantity: 0,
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
      const cart = wx.getStorageSync(`shop-cart-${this.uid}`);
      const list = Array.isArray(cart) ? cart : [];
      const pending = wx.getStorageSync(`shop-pending-${this.uid}`);
      this.requestId = pending ? pending.requestId : uuid();
      // 下单前剔掉已下架的商品，并同步回本地购物车
      const valid = list.filter((line) =>
        (catalog.products || []).some((p) => p.id === line.productId),
      );
      if (valid.length !== list.length)
        wx.setStorageSync(`shop-cart-${this.uid}`, valid);
      this.cart = valid;
      const toppingMap = {};
      (catalog.toppings || []).forEach((t) => (toppingMap[t.id] = t));
      const categoryMap = {};
      (catalog.categories || []).forEach((c) => (categoryMap[c.id] = c));
      const lines = valid.map((line) => {
        const product = (catalog.products || []).find((p) => p.id === line.productId);
        const brand = categoryMap[product.categoryId] || {};
        const size = sizeOf(product, line.size);
        const milk = (brand.milks || []).find((m) => m.id === line.milkId) || null;
        const toppings = (line.toppingIds || []).map((id) => toppingMap[id]).filter(Boolean);
        const unit =
          size.price +
          (milk ? milk.price : 0) +
          toppings.reduce((n, t) => n + t.price, 0);
        return {
          key: line.key,
          product,
          brand: brand.name || "",
          quantity: line.quantity,
          toppings,
          size,
          milk,
          unit,
          lineTotal: unit * line.quantity,
          spec: [
            size.name,
            milk ? milk.name : "",
            line.ice,
            line.sugar,
            toppings.map((t) => t.name).join("·"),
          ]
            .filter(Boolean)
            .join(" / "),
        };
      });
      if (!lines.length) throw new Error("购物车是空的，先回菜单选一杯");
      this.setData({
        lines,
        total: lines.reduce((n, l) => n + l.lineTotal, 0),
        quantity: lines.reduce((n, l) => n + l.quantity, 0),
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
      items: this.cart.map((line) => ({
        productId: line.productId,
        quantity: line.quantity,
        size: line.size || "medium",
        milkId: line.milkId || "",
        ice: line.ice || "",
        sugar: line.sugar || "",
        toppingIds: line.toppingIds || [],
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
