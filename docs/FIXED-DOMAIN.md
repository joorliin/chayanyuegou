# 固定公网域名

## 先说结论

**能做到"完全免费 + 全自动 + 固定"的路子不存在**，原因是三条硬约束：

1. 所有免费固定域名服务（DuckDNS、ngrok、eu.org、us.kg、FreeDNS）都要邮箱注册拿 token，没法无人值守开通。
2. `sslip.io` / `nip.io` 这类免注册方案需要你的路由器做端口映射，而你这台路由器 **UPnP 未开启**（脚本已实测），并且 `59.61.216.124:3100` 从外部不可达。
3. Cloudflare 命名隧道要求域名托管在 Cloudflare，所以**必须有一个属于你的域名**。

`trycloudflare.com` 的免费隧道每次重启都会换名字，这就是你反复遇到的根源。

---

## 三条路对比

| 方案 | 到手时间 | 成本 | 地址示例 | 能进小程序 |
|---|---|---|---|---|
| **A. 买域名 + CF 命名隧道**（推荐） | ~20 分钟 | ¥1–9/年 | `https://chayan-yuegou.top/couple/` | 备案后可 |
| **B. 免费域名 + CF 命名隧道** | 10 分钟 ~ 数周 | 免费 | `https://chayan-yuegou.us.kg/couple/` | 备案后可 |
| **C. ngrok 免费静态域名** | ~2 分钟 | 免费 | `https://xxx.ngrok-free.app/couple/` | 不能 |

---

## 方案 A：买域名 + 命名隧道（最稳，~20 分钟）

### 1. 买域名

腾讯云 / 阿里云 / Namesilo 都行，建议名字：

```
chayan-yuegou.top      ← .top 首年常见活动价 ¥1–9
chayan-yuegou.xyz      ← 首年约 ¥10
```

`.com` 约 ¥60–90/年。只用于本页隧道，不建站，`.top` 足够。

### 2. 托管到 Cloudflare

1. 注册 Cloudflare（免费）→ Add a site → 输入域名 → 选 Free 计划。
2. CF 给你两条 NS（形如 `xxx.ns.cloudflare.com`）。
3. 回注册商后台，把 DNS 服务器改成这两条。
4. 等 CF 面板显示 **Active**（几分钟到几小时）。

### 3. 一键配置

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File D:\Test\CHADOG\platform\scripts\fixed-domain.ps1 -Domain chayan-yuegou.top
```

脚本会自动：授权 Cloudflare → 建隧道 `couple` → 绑定 DNS → 写 `~/.cloudflared/config.yml` → 起隧道 → 把 `config\couple.js` 的 `public` 改成固定地址 → 健康检查。

第一次会弹浏览器让你选域名所在的 CF 账号，点授权即可。

### 4. 开机自启（可选）

```powershell
# 管理员 PowerShell
& D:\Test\CHADOG\platform\bin\cloudflared.exe service install
& D:\Test\CHADOG\platform\bin\cloudflared.exe service start
```

---

## 方案 B：免费域名（省钱，但看运气）

| 服务 | 注册方式 | 审核 | 稳定性 |
|---|---|---|---|
| `us.kg` / `dpdns.org`（DigitalPlat） | GitHub 账号登录 | 约 10 分钟 | 个人运营，一般 |
| `eu.org` | 网页填表 + 邮箱 | 数天到数周，人工 | 老牌，较稳 |

拿到域名后同样把 NS 指到 Cloudflare，再跑方案 A 的第 3 步命令。

> 注意：`eu.org` 的子域名在部分解析链路上不稳定，不建议长期跑业务。

---

## 方案 C：ngrok 免费静态域名（2 分钟，只适合 H5）

1. 注册 https://dashboard.ngrok.com （邮箱即可）。
2. 复制 authtoken，申请一个免费 Static Domain（形如 `chayan-yuegou.ngrok-free.app`）。
3. 下载 `ngrok.exe` 后在 `platform\bin` 里：

```powershell
.\ngrok.exe config add-authtoken <YOUR_TOKEN>
.\ngrok.exe http 3100 --url chayan-yuegou.ngrok-free.app
```

4. 小程序端请求要在 header 里加一条，绕开 ngrok 的浏览器提示页：

```js
header: {
  "content-type": "application/json",
  "ngrok-skip-browser-warning": "true"
}
```

**限制**：域名不属于你、未备案 → 小程序后台配不进去，只能当 H5 用。

---

## 小程序那道坎，固定域名也绕不过

固定域名解决的是"地址不再变"，但微信要求的是：

1. 域名**已 ICP 备案**（7–20 天，需国内服务器配合）
2. 小程序后台「服务器域名」白名单
3. 小程序本身**备案**（1–7 天）

三条缺一条，别人的手机上就打不开。这不是隧道方案能解决的，是微信平台侧的准入规则。

所以现实顺序是：

```
现在：命名隧道固定地址 → 你自己 + 开发者工具 + 体验版实测
同期：跑域名备案（并行，不占用你时间）
备案下来：后台配白名单 → 体验版给女朋友 → 转正式版
```

---

## 进程守护建议

`trycloudflare` 隧道会自己掉线（今天已经掉过一次，导致手机报"网络有点慢"）。命名隧道 + `service install` 后由系统服务托管，掉线会自动重连，这才是长期可用的形态。
