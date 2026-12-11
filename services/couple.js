import { coupleConfig } from "../config/couple";

// 后端 origin，用于拼接头像等静态资源地址
export const apiOrigin = coupleConfig.apiBase.replace(/\/couple\/api\/?$/, "");

export const api = (path, method = "GET", data, attempt = 0) =>
  new Promise((resolve, reject) => {
    wx.request({
      url: `${coupleConfig.apiBase}/${path}`,
      method,
      data,
      timeout: 15000,
      header: {
        "content-type": "application/json",
        // 走 ngrok 免费域名时绕开浏览器提示页；对其它域名无副作用
        "ngrok-skip-browser-warning": "true",
      },
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(res.data);
        else
          reject(new Error(res.data.message || "门店暂时忙不过来，请稍后重试"));
      },
      fail() {
        if (method === "GET" && attempt < 1)
          setTimeout(
            () => api(path, method, data, attempt + 1).then(resolve, reject),
            600,
          );
        else
          reject(new Error("网络有点慢，请检查网络后重试；未提交的订单可原样重试"));
      },
    });
  });

export const login = (persona = "demo-a") =>
  coupleConfig.demoMode
    ? api("login", "POST", { mode: "demo", persona })
    : new Promise((resolve, reject) =>
        wx.login({
          success: (r) =>
            r.code
              ? api("login", "POST", { mode: "wechat", code: r.code }).then(
                  resolve,
                  reject,
                )
              : reject(new Error("微信登录失败，请重试")),
          fail: () => reject(new Error("微信登录失败，请重试")),
        }),
      );

// 微信 chooseAvatar 给的是临时文件路径，读成 base64 再交给服务端落盘
export const uploadAvatar = (uid, avatarUrl) =>
  new Promise((resolve, reject) => {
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
        api(`avatar/${uid}`, "POST", {
          data: `data:image/${mime};base64,${base64}`,
        }).then(resolve, reject);
      },
      fail: () => reject(new Error("读取头像失败，请重试")),
    });
  });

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
