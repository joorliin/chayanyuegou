# 让茶颜悦狗走公网

目标：数据库留在你这台电脑，别人的手机能打开、能登录、能点单，双方数据互通。

## 一句话结论

- **想今天就用**：跑 `platform\scripts\tunnel.cmd`，把拿到的 `https://xxx.trycloudflare.com/couple/` 发给对方，微信里点开。
- **想地址固定不变**：买个域名 + Cloudflare 命名隧道，半天搞定，仍然免备案、数据仍在你本机。
- **想让对方点开是小程序卡片**：必须有**已完成 ICP 备案的域名** + **小程序备案**，周期 2–4 周。这是微信的硬门槛，不是配置问题。

---

## 先说清楚：你撞的不是一个问题，是三个

| # | 问题 | 现象 | 解法 |
|---|---|---|---|
| 1 | 服务只在局域网可达 | 别人手机连不上，你自己的电脑一切正常 | 内网穿透 / 端口映射 |
| 2 | 小程序 `wx.request` 有域名白名单 | 开发者工具能跑，真机 / 别人手机报"不在合法域名列表" | HTTPS + 已备案域名 + 后台配置 |
| 3 | 分享给别人 = 体验版或正式版 | 你勾的"不校验合法域名"只对**你自己的调试**生效 | 走白名单，或用 H5 链接 |

你的项目本身没问题：后端监听 `0.0.0.0:3100`，H5 用相对路径 `/couple/api/`，域名指过来就自动适配，不用改前端。

---

## 方案 A：今天就能用（H5 直链，零成本）

项目自带一份功能完整的 H5（点单、情侣配对、券、心愿墙），和小程序是同一套业务与同一份数据库。

```powershell
# 双击也可以：platform\scripts\tunnel.cmd
powershell -NoProfile -ExecutionPolicy Bypass -File D:\Test\CHADOG\platform\scripts\tunnel.ps1 -SyncMiniProgram
```

输出里拿到：

```
公网地址：https://xxx.trycloudflare.com/couple/
管理后台：https://xxx.trycloudflare.com/couple/admin/
```

把 `公网地址` 发给对方即可。**两个人在各自的手机上各点一次身份**：一个选小茶，一个选小狗，之后订单、券、心愿墙就互通了。

### 必须知道的四个限制

1. **电脑关机 / 休眠 / 断网 → 链接立刻失效。** 你这台机器就是服务器。
2. **每次重跑脚本域名都会变。** 加 `-SyncMiniProgram` 时脚本会自动把新地址写回 `config\couple.js`，你回微信开发者工具重新编译即可。
3. **Cloudflare 免费隧道按出口 IP 限流。** 报 `status 429` 就是被限流，等 3–10 分钟重跑；长期用请看方案 B。
4. **trycloudflare 域名偶尔会被微信拦**，提示"非微信官方网页"。让对方点右上角 `···` → 「在浏览器打开」即可；介意的话走方案 B。

### 手机和电脑同一个 WiFi 时的免公网自测

```text
http://<电脑局域网IP>:3100/couple/
```

查看 IP：`ipconfig`。连不上多半是 Windows 防火墙，放行一次：

```powershell
New-NetFirewallRule -DisplayName "茶颜悦狗 3100" -Direction Inbound -Protocol TCP -LocalPort 3100 -Action Allow
```

---

## 方案 B：固定域名（推荐长期用，仍然免备案）

服务器在你本机、只出隧道、不放数据上云，所以域名不需要 ICP 备案，HTTPS 由 Cloudflare 自动签发。

### 1. 准备

- 一个域名（`.top` / `.xyz` 首年几块到几十块，`.com` 约 ¥60–90/年）
- 免费 Cloudflare 账号
- 已装好的 `platform\bin\cloudflared.exe`（本仓库已带）

### 2. 把域名交给 Cloudflare

域名注册商后台改 NS 为 Cloudflare 给你的两条（形如 `xxx.ns.cloudflare.com`），等生效。

### 3. 建命名隧道（固定域名，不会每次变）

```powershell
$cf = 'D:\Test\CHADOG\platform\bin\cloudflared.exe'
& $cf tunnel login                                   # 浏览器里授权你的域名
& $cf tunnel create couple                           # 记下输出的 UUID
& $cf tunnel route dns couple tea.你的域名.com        # 自动加一条 CNAME
```

新建 `C:\Users\<你>\.cloudflared\config.yml`：

```yaml
tunnel: <上一步的 UUID>
credentials-file: C:\Users\<你>\.cloudflared\<UUID>.json
ingress:
  - hostname: tea.你的域名.com
    service: http://localhost:3100
  - service: http_status:404
```

### 4. 起隧道

```powershell
& $cf tunnel run couple
```

得到固定地址：`https://tea.你的域名.com/couple/`，以后每次开机跑一次这条命令即可。

### 5. 想要开机自启

```powershell
& $cf service install
& $cf service start
```

（需要管理员权限；改完配置要 `service uninstall` 再 `install`。）

### 6. 让小程序也指向它

把 `config\couple.js` 的 `public` 改成 `https://tea.你的域名.com/couple/api`，`current` 保持 `"public"`。

> ⚠️ 这一步只对**开发者工具 + 真机调试**有效。要让**别人**的小程序也能用，看方案 C。

---

## 方案 C：微信小程序真身（要备案，2–4 周）

### 硬门槛清单（缺一项就走不通）

| 门槛 | 说明 | 周期 |
|---|---|---|
| 小程序 AppID | 你已有 `wx9e3057022ba8fdde` | 已有 |
| **域名 ICP 备案** | 微信配置服务器域名时校验，未备案直接报错。需要一台**中国大陆**服务器配合备案 | 7–20 天 |
| **小程序备案** | 2023 年后强制，微信后台「设置 → 基本设置 → 小程序备案」，个人主体可办，需身份证 + 人脸 | 1–7 天 |
| HTTPS | 域名必须 `https://`，不能带端口、不能是 IP | 即时 |
| 服务器域名白名单 | 微信后台「开发 → 开发管理 → 开发设置 → 服务器域名 → request 合法域名」 | 即时 |
| 分发 | 体验版：加对方为体验成员（上限 15 人）；正式版：提交审核 | 1–7 天 |

补充事实，避免白折腾：

- 免费二级域名（`trycloudflare.com`、`ngrok.io`、`loca.lt`）**无法**配置进小程序白名单——微信要求域名归属你、且已备案。
- `localhost`、局域网 IP、`http://` 在真机 / 别人手机上都不成立。
- 个人主体小程序不能开支付，但你这个只用虚拟爱心币，不需要支付，个人主体够用。
- 正式发布要选服务类目，"情侣互动"可能不好归类而驳回；驳回也不影响 H5 方案继续用。

### 完整操作顺序

1. 买域名 + 买一台国内轻量服务器（备案要用）。
2. 在该云厂商备案系统提交 ICP 备案，等通过。
3. 按方案 B 把域名接到 Cloudflare 命名隧道（或直接解析到服务器用 nginx 反代，配置见 `deploy\nginx-location.conf`）。
4. 微信后台 → 开发设置 → 服务器域名 → request 合法域名填 `https://tea.你的域名.com`。
5. `config\couple.js` 的 `public` 改成 `https://tea.你的域名.com/couple/api`。
6. 微信开发者工具「上传」→ 版本管理 → 设为体验版 → 成员管理里加对方微信号。
7. 想给更多人用，提交审核转正式版。

### 登录方式二选一

- `demoMode: true`（当前）：进小程序点一下选身份，不需要 AppSecret，最简单，情侣两人够用。
- `demoMode: false`：走 `wx.login` + 服务端 `WX_APP_ID` / `WX_APP_SECRET`，每人自动一个 openid 身份。需要 `platform\.env` 里配好，且服务端 `NODE_ENV=production` 时不能开 demo：

```ini
DEMO_MODE=false
WX_APP_ID=wx9e3057022ba8fdde
WX_APP_SECRET=<小程序后台获取，只放服务端>
```

---

## 数据到底在哪

```
platform\.data\        ← PGlite 数据库目录，所有订单、用户、券都在这
platform\.server.log   ← 后端日志
platform\.tunnel.log   ← 隧道日志
```

- 走隧道只是把 HTTP 请求转发到你本机，**没有任何数据上传到 Cloudflare**。
- 备份：停掉服务，整个复制 `.data` 目录即可。
- 想换成正式 PostgreSQL：用 `compose.yaml`，`docker compose up -d --build`，数据落到 `couple-db` 卷。

---

## 排错表

| 现象 | 原因 | 处理 |
|---|---|---|
| `quick tunnel provisioning failed with status 429` | Cloudflare 对出口 IP 限流 | 等 3–10 分钟重跑；或改用方案 B 命名隧道 |
| 隧道起来了，打开 502 | 后端没跑 / 端口不对 | 先开 `http://127.0.0.1:3100/couple/api/health` 确认 |
| 微信提示"非微信官方网页" | 未备案域名被拦 | 右上角 → 在浏览器打开；长期用方案 B/C |
| 小程序报"不在以下 request 合法域名列表中" | 域名没配 / 没用 HTTPS / 用了 IP 或端口 | 按方案 C 门槛清单逐项核 |
| 后台配置域名提示"未备案" | 域名 ICP 备案未通过 | 只能等备案；期间用 H5 |
| 手机打不开局域网 IP | 防火墙 / 不同网段 | 放行 3100，确认同一 WiFi |
| 隧道进程活着但域名打不开 | DNS 生效延迟（命名隧道） | 等 1–5 分钟；`nslookup tea.你的域名.com` 看解析 |
| 脚本中文乱码 | `.ps1` 丢了 BOM，PowerShell 5.1 按 ANSI 读 | 用 UTF-8 **带 BOM** 保存，别用普通记事本另存 |

---

## 本次改动清单

| 文件 | 改动 |
|---|---|
| `config\couple.js` | 三档接口地址（devtools / lan / public），`current` 切换；被脚本自动同步 |
| `platform\scripts\tunnel.ps1` | 新增：健康检查 → 起后端 → 起隧道 → 打印地址 → 可选写回小程序配置 |
| `platform\scripts\tunnel.cmd` | 新增：双击运行 |
| `platform\bin\cloudflared.exe` | 新增：Cloudflare 隧道客户端 2026.12.0 |
| `platform\web\index.html` | 加 favicon、manifest、iOS 全屏 meta，支持"添加到主屏幕" |
| `platform\web\public\manifest.webmanifest` | 新增：PWA manifest |
| `platform\dist\web\*` | 同步上述静态改动（已生效） |
