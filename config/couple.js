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
  apiBase: API[current],
  // false = 走 wx.login + 服务端 WX_APP_ID / WX_APP_SECRET，只能在微信里跑。
  // 服务端 platform\.env 已配 DEMO_MODE=false，两边必须一致。
  demoMode: false,
};
