import { coupleConfig } from "../config/couple";

// 后端 origin，用于拼接 HTTP 模式下的静态资源地址
export const apiOrigin = coupleConfig.apiBase.replace(/\/couple\/api\/?$/, "");

const isCloudFile = (path) => typeof path === "string" && path.startsWith("cloud://");
export const resolveAvatar = (path) =>
  !path ? "" : isCloudFile(path) ? path : apiOrigin + path;

// ---------- 云开发模式 ----------
const call = (path, extra = {}) =>
  new Promise((resolve, reject) => {
    wx.cloud.callFunction({
      name: "couple",
      data: { path, ...extra },
      success(res) {
        const r = (res && res.result) || {};
        if (r.ok) resolve(r.data);
        else reject(new Error(r.message || "门店暂时忙不过来，请稍后重试"));
      },
      fail() {
        reject(new Error("网络有点慢，请稍后重试"));
      },
    });
  });

function cloudApi(path, data) {
  const [rawPath, rawQuery] = path.split("?");
  const query = {};
  if (rawQuery) {
    rawQuery.split("&").forEach((kv) => {
      const [k, v] = kv.split("=");
      query[k] = decodeURIComponent(v || "");
    });
  }
  const seg = rawPath.split("/").filter(Boolean);

  if (rawPath === "login") return call("login");
  if (rawPath === "catalog") return call("catalog");
  if (rawPath === "health") return call("health");
  if (rawPath === "profile") return call("profile", { query });
  if (seg[0] === "profile" && seg[1]) return call("profile-update", { body: data });
  if (seg[0] === "claim") return call("claim");
  if (seg[0] === "orders" && seg.length === 2) return call("order", { body: data });
  if (seg[0] === "orders" && seg.length === 3)
    return call("order-action", { orderId: seg[2], body: data });
  if (seg[0] === "entries" && seg.length === 2) return call("entry", { body: data });
  if (seg[0] === "entries" && seg.length === 3)
    return call("entry-action", { entryId: seg[2], body: data });
  if (rawPath === "admin") return call("admin", { query });
  if (seg[0] === "admin" && seg[1] === "orders" && seg[2])
    return call("admin-order", { orderId: seg[2], body: data });
  if (seg[0] === "admin" && seg[1] && seg[2])
    return call("admin-save", { kind: seg[1], entityId: seg[2], body: data });
  return Promise.reject(new Error("接口不存在"));
}

// ---------- HTTP 模式（本地开发 / H5） ----------
const httpApi = (path, method = "GET", data, attempt = 0) =>
  new Promise((resolve, reject) => {
    wx.request({
      url: `${coupleConfig.apiBase}/${path}`,
      method,
      data,
      timeout: 15000,
      header: {
        "content-type": "application/json",
        "ngrok-skip-browser-warning": "true",
      },
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(res.data);
        else reject(new Error(res.data.message || "门店暂时忙不过来，请稍后重试"));
      },
      fail() {
        if (method === "GET" && attempt < 1)
          setTimeout(
            () => httpApi(path, method, data, attempt + 1).then(resolve, reject),
            600,
          );
        else
          reject(new Error("网络有点慢，请检查网络后重试；未提交的订单可原样重试"));
      },
    });
  });

export const api = (path, method = "GET", data, attempt = 0) =>
  coupleConfig.cloudMode ? cloudApi(path, data) : httpApi(path, method, data, attempt);

export const login = (persona = "demo-a") => {
  if (coupleConfig.cloudMode) return call("login");
  return coupleConfig.demoMode
    ? httpApi("login", "POST", { mode: "demo", persona })
    : new Promise((resolve, reject) =>
        wx.login({
          success: (r) =>
            r.code
              ? httpApi("login", "POST", { mode: "wechat", code: r.code }).then(resolve, reject)
              : reject(new Error("微信登录失败，请重试")),
          fail: () => reject(new Error("微信登录失败，请重试")),
        }),
      );
};

// 头像：云开发直接传云存储拿 fileID；HTTP 模式读 base64 交给服务端落盘
export const uploadAvatar = (uid, avatarUrl) => {
  if (coupleConfig.cloudMode) {
    const matched = /\.([a-zA-Z0-9]+)$/.exec(avatarUrl);
    const ext = (matched && matched[1]) || "jpg";
    return new Promise((resolve, reject) => {
      wx.cloud.uploadFile({
        cloudPath: `avatars/${uid}-${Date.now()}.${ext}`,
        filePath: avatarUrl,
        success(res) {
          api(`profile/${uid}`, "POST", { avatar: res.fileID }).then(resolve, reject);
        },
        fail() {
          reject(new Error("头像上传失败，请重试"));
        },
      });
    });
  }
  return new Promise((resolve, reject) => {
    wx.getFileSystemManager().readFile({
      filePath: avatarUrl,
      encoding: "base64",
      success: (file) => {
        const base64 = file.data;
        const mime = base64.startsWith("iVBORw0KGgo")
          ? "png"
          : base64.startsWith("UklGR")
            ? "webp"
            : "jpeg";
        api(`avatar/${uid}`, "POST", { data: `data:image/${mime};base64,${base64}` }).then(
          resolve,
          reject,
        );
      },
      fail: () => reject(new Error("读取头像失败，请重试")),
    });
  });
};

export const uuid = () =>
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === "x" ? r : (r & 3) | 8).toString(16);
  });

export const date = (value) => {
  const d = new Date(new Date(value).getTime() + 8 * 3600000);
  return `${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
};

export const statuses = {
  pending: "待接单",
  accepted: "制作中",
  completed: "已完成",
  cancelled: "已取消",
};
