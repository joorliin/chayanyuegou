// 茶颜悦狗 · 接口地址三档切换
//   devtools → 微信开发者工具模拟器，本机 127.0.0.1
//   lan      → 真机与电脑同一 WiFi，用电脑局域网 IP（换网络/IP 会变）
//   public   → 公网 HTTPS 地址。分享给别人、体验版、正式版都必须用这一档。
//
// public 这一行由 platform\scripts\tunnel.ps1 -SyncMiniProgram 自动写入，不用手改。
// 手动切换：把下面 current 改成 devtools / lan / public。
const API = {
  devtools: "http://127.0.0.1:3100/couple/api",
  lan: "http://192.168.116.35:3100/couple/api",
  public: "https://semiconductor-helped-mountain-control.trycloudflare.com/couple/api",
};

const current = "public";

export const coupleConfig = {
  // 云开发模式：接口走 wx.cloud.callFunction，不经过 request 域名白名单，
  // 体验版 / 正式版给别人用都不需要备案域名。数据存云数据库。
  cloudMode: true,
  // 云开发控制台 → 设置 → 环境 ID，形如 chayan-yuegou-1a2b3c
  cloudEnv: "cloud1-d6gbtcxfp27bd5aab",

  // 关闭云开发（cloudMode: false）时，下面这行才会生效
  apiBase: API[current],
  demoMode: false,
};
