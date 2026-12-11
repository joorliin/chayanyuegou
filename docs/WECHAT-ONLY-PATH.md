# 只有小程序入口：真实微信登录 + 最短公网路径

前提：不要 H5，只让微信小程序能进；数据留在本机 `platform\.data`。

---

## 一、代码侧已经改完并验证

| 项 | 状态 | 证据 |
|---|---|---|
| `platform\.env` 写入 AppID / AppSecret | 完成 | 文件已建，`.gitignore` 覆盖 |
| 凭证真实性 | **已验证有效** | `cgi-bin/token` 返回 `access_token`（长度 137） |
| `DEMO_MODE=false` | 完成 | `health` 返回 `"mode":"wechat"` |
| 体验身份登录已关闭 | 完成 | `POST login {mode:demo}` → `403` |
| 微信登录缺 code | 正常拦截 | `400 缺少微信登录凭证` |
| 微信登录假 code | 真实回源校验 | `400 微信登录已失效`（微信侧拒绝，说明确实在调 `jscode2session`） |
| 小程序 `config\couple.js` | `demoMode: false` | 走 `wx.login` |

后端已用新配置重启（`dist/server/main.js` + Node 24）。

---

## 二、现在就能验证（5 分钟，不用等备案）

1. 微信开发者工具打开 `D:\Test\CHADOG`，**重新编译**。
2. 点「入座小馆」。
   - `wx.login` 拿 code → 后端换 openid → 自动建号，初始 520 爱心币。
   - 服务端 `platform\.server.log` 会看到正常请求；DB 里 `users` 表新增一条带 `openid` 的记录。
3. 点开发者工具「预览」，用你自己手机扫码。
   - 能正常进、能下单 → 说明你这台机器的开发版链通了。
   - 报「不在以下 request 合法域名列表中」→ 说明真机仍校验，往下看第三节。

> 开发者工具里 `project.config.json` 的 `urlCheck: false` 已生效，所以工具内一定能跑。

---

## 三、决定性问题：别人手机能不能用

**30 秒判定法**，别猜，直接测：

1. 开发者工具「上传」→ 微信公众平台「版本管理」→ 把开发版**设为体验版**。
2. 「成员管理」→ 添加你女朋友的微信号为**体验成员**（上限 15 人）。
3. 把体验版二维码发给她，让她打开、点单。

| 结果 | 含义 | 下一步 |
|---|---|---|
| 能正常下单 | 体验版没校验域名，你直接成了 | 保持 `tunnel.cmd` 常开即可 |
| 弹「不在以下 request 合法域名列表中」/ 请求全失败 | 体验版按后台白名单校验 | **必须备案域名**，见第四节 |

这条是分水岭：体验版是上传到微信服务器的代码包，**不受你本地 `urlCheck` 开关影响**，只认微信后台「服务器域名」里配置的合法域名。

---

## 四、唯一稳定解：备案域名

### 硬门槛

| 项 | 要求 | 周期 | 成本参考 |
|---|---|---|---|
| 域名 | 已通过 ICP 备案；HTTPS；不能带端口；不能是 IP | 7–20 天 | `.top` 首年 ~¥9，`.com` ~¥60–90/年 |
| 国内服务器 | 备案必须绑定国内接入商（轻量应用服务器即可） | 即时 | ~¥50–100/年 |
| 小程序备案 | 微信后台「设置 → 基本设置 → 小程序备案」，个人主体可办 | 1–7 天 | 免费 |
| 分发 | 体验版加成员，或提交审核转正式版 | 1–7 天 | 免费 |

### 顺序（照抄）

1. 买域名 + 国内轻量服务器（同一家云厂商，后面备案省事）。
2. 域名实名认证 → 云厂商备案系统提交 ICP 备案（身份证 + 人脸 + 网站名称）。
3. 备案通过后，域名 A 记录指向这台服务器。
4. 服务器上跑 `frps`，本机跑 `frpc`，把本地 3100 反代到服务器 443（配置见下）。
5. 微信公众平台 →「开发 → 开发管理 → 开发设置 → 服务器域名 → request 合法域名」填 `https://tea.你的域名.com`。
6. `config\couple.js` 的 `public` 改成 `https://tea.你的域名.com/couple/api`，`current` 保持 `"public"`。
7. 上传体验版 / 提交审核。

### frp 反代配置（本地出网 → 国内服务器，数据不落地）

服务器 `frps.toml`：

```toml
bindPort = 7000
vhostHTTPSPort = 443
auth.method = "token"
auth.token = "REPLACE_WITH_LONG_TOKEN"
```

本机 `frpc.toml`（frp 0.52+ 用 TOML）：

```toml
serverAddr = "VPS_IP"
serverPort = 7000
auth.method = "token"
auth.token = "REPLACE_WITH_LONG_TOKEN"

[[proxies]]
name = "couple-https"
type = "https"
customDomains = ["tea.example.com"]

[proxies.plugin]
type = "https2http"
localAddr = "127.0.0.1:3100"
crtPath = "C:/frp/tea.example.com.crt"
keyPath = "C:/frp/tea.example.com.key"
hostHeaderRewrite = "127.0.0.1"
```

- TLS 在 `frpc` 本地终止，再走 `http` 到 `127.0.0.1:3100`，所以证书文件放在**本机**。
- 证书用云厂商免费证书下载，或 `acme.sh --issue --dns` 在本机签。
- 服务器安全组放行 7000、443。
- 本机 `frpc` 常驻：`frpc.exe -c frpc.toml`，加计划任务开机启动。

> 为什么不用 Cloudflare 命名隧道配备案域名：备案要求域名解析并接入国内服务器，解析到境外会被接入商核验后注销备案。想稳定就别混搭。

---

## 五、备案期间的过渡：预览码

- 「预览」生成的二维码约 25 分钟有效，对方必须已是**项目成员**。
- 每次要重新生成发给她，体验差，但能临时用。
- 前提是体验版/预览不触发域名校验（第三节测一下就知道）。

---

## 六、别再试的死路

| 想法 | 为什么不行 |
|---|---|
| 把 `xxx.trycloudflare.com` 填进「服务器域名」 | 域名不属于你、未备案，微信校验直接拒 |
| 填局域网 IP / `localhost` / 带端口的地址 | 小程序只接受域名 + 443 |
| 真机报错就改 `urlCheck: false` | 只对开发者工具生效，别人手机上无效 |
| 用 ngrok / loca.lt 免费域名 | 同样未备案、非你所有 |
| 让女朋友装开发者工具 | 不现实，且要求她登录你自己的开发者账号 |

---

## 七、排错

| 现象 | 原因 | 处理 |
|---|---|---|
| 小程序登录报「缺少微信登录凭证」 | `demoMode: true` 但服务端已关 demo | 两边都改成 false / true 保持一致 |
| 登录报「尚未配置微信登录」 | `.env` 没被读到 | 确认 `platform\.env` 存在，且服务从 `platform` 目录启动 |
| 登录报「微信登录已失效」 | code 过期（5 分钟）或 AppSecret 错 | 重新点登录；凭证已验过有效 |
| `health` 还是 `mode:demo` | 服务没重启 | 杀掉旧 node，跑 `tunnel.cmd` |
| 体验版白屏 | 域名校验失败导致首屏接口 400/失败 | 按第三节判定 |
| 后台配域名提示「未备案」 | ICP 备案未通过 | 只能等备案 |

---

## 八、安全提醒

AppSecret 已经在聊天里明文出现过。虽然只在小程序服务端使用，仍建议在微信公众平台「开发管理 → 开发设置」里**重置一次 AppSecret**，再把新值写进 `platform\.env`（重置后旧值立即失效，本机配置要同步更新）。
