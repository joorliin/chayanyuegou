# 用 jorlin.cloud 让小程序公网可用

## 第 0 步：先验证 `.cloud` 能不能备案（决定一切）

微信要求小程序请求的域名**已 ICP 备案**。而备案只接受**工信部批复的域名后缀**。

`.cloud` 大概率**不在**批复名单里（工信部公示列表里能查），但只有备案系统能给你确定答复：

1. 登录腾讯云 → 备案 → 新增备案
2. 域名填 `jorlin.cloud`，点下一步
3. 看系统提示

| 结果 | 后续 |
|---|---|
| 可以备案 | 按本文档继续 |
| **提示「域名后缀不支持备案」** | `.cloud` 只能做 H5；小程序需要另买一个可备案域名（`.top` 约 ¥9/年、`.cn`/`.com` 约 ¥30–70/年） |

**这一步不通过，下面全白做**，所以先做。

---

## 第 1 步：买一台境内轻量应用服务器

腾讯云备案对云资源有硬性要求（官方文档）：

| 要求 | 说明 |
|---|---|
| 地域 | **中国境内**（香港/境外不能备案） |
| 计费 | **包年包月**（按量付费不行） |
| 时长 | **包月 3 个月及以上**，且备案期间剩余有效期 ≥ 1 个月 |
| 带宽 | 不能为 0，需绑定境内公网 IP（不支持 EIP） |

推荐：**轻量应用服务器 Lighthouse**，2 核 2G，Ubuntu 22.04。买 3 个月或直接 1 年。

个人账号同一实例可备案 5 个网站/APP，够用。

---

## 第 2 步：域名解析（DNSPod，现在就能配）

你的 `jorlin.cloud` 已经在 DNSPod（`spinach/baritone.dnspod.net`）。

在 DNSPod 控制台加两条记录：

| 主机记录 | 类型 | 记录值 | 用途 |
|---|---|---|---|
| `@` | A | `<服务器公网IP>` | 主域名 |
| `api` | A | `<服务器公网IP>` | 可选，接口专用 |

备案期间解析可以保留，备案审核会校验「域名是否解析到该服务器」。

---

## 第 3 步：备案

1. 腾讯云 → 备案 → 新增备案（企业/个人按实际）
2. 网站名称别用「小程序」「微信」等词，写「茶颜小馆」这类正常名称
3. 提交后等管局审核，**7–20 个工作日**
4. 通过后拿到 ICP 备案号

同时去微信公众平台做**小程序备案**：设置 → 基本设置 → 小程序备案（1–7 天）。

---

## 第 4 步：服务器部署（Ubuntu 22.04）

```bash
# 1. 上传证书（腾讯云 SSL 下载 Nginx 版本，得到两个文件）
sudo mkdir -p /etc/nginx/ssl
sudo vim /etc/nginx/ssl/jorlin.cloud_bundle.crt
sudo vim /etc/nginx/ssl/jorlin.cloud.key
sudo chmod 600 /etc/nginx/ssl/*

# 2. 装 nginx 和 frp
sudo apt update && sudo apt install -y nginx curl unzip
curl -L -o /tmp/frp.tar.gz https://github.com/fatedier/frp/releases/download/v0.61.1/frp_0.61.1_linux_amd64.tar.gz
sudo mkdir -p /opt/frp
sudo tar -xzf /tmp/frp.tar.gz -C /opt/frp --strip-components=1

# 3. 放 frps 配置（仓库里的 deploy/frps.toml）
sudo vim /opt/frp/frps.toml

# 4. 启 frps
sudo /opt/frp/frps -c /opt/frp/frps.toml

# 5. 放 nginx 站点配置（仓库里的 deploy/nginx-jorlin.conf）
sudo vim /etc/nginx/conf.d/jorlin.conf
sudo nginx -t && sudo systemctl reload nginx
```

**安全组放行**：`22`、`80`、`443`、`7000`。
`7100` **不要**放行（frps 的 `allowPorts` + 安全组双重限制，只给 nginx 本地访问）。

> 如果服务器拉 GitHub 慢，用国内镜像替换 frp 下载地址，或本地上传压缩包。

---

## 第 5 步：本地起 frpc

1. 下载 `frp_0.61.1_windows_amd64.zip`，解压出 `frpc.exe` 放到 `D:\Test\CHADOG\platform\bin\`
2. 复制 `deploy/frpc.toml` 到 `platform\bin\frpc.toml`，改三处：
   - `serverAddr` = 服务器公网 IP
   - `auth.token` = 与 frps 一致的长随机串
3. 起隧道：

```powershell
cd D:\Test\CHADOG\platform
# 先确保后端在跑
powershell -File scripts\tunnel.ps1 -NoServer   # 只起后端，不建 cloudflared
# 再起 frp
.\bin\frpc.exe -c .\bin\frpc.toml
```

4. 本机验证：

```powershell
curl.exe https://jorlin.cloud/couple/api/health
# 期望 {"ok":true,"mode":"wechat","database":"pglite"}
```

---

## 第 6 步：微信后台配置

1. 微信公众平台 → 开发 → 开发管理 → 开发设置 → **服务器域名**
2. `request 合法域名` 填 `https://jorlin.cloud`（不带路径、不带端口）
3. 每月可修改 5 次，一次填对

然后改小程序配置：

```js
// config/couple.js
public: "https://jorlin.cloud/couple/api",
const current = "public";
```

---

## 第 7 步：验证顺序（别跳）

```powershell
# 1. 域名解析
nslookup jorlin.cloud

# 2. HTTPS 证书
curl.exe -I https://jorlin.cloud/couple/api/health

# 3. 后端链路
curl.exe https://jorlin.cloud/couple/api/health

# 4. 微信后台白名单保存成功

# 5. 真机打开小程序 → 我的 → 微信登录
```

`/health` 返回 `mode:wechat` 就说明整条链路通了。

---

## 常见失败

| 现象 | 原因 |
|---|---|
| `502 Bad Gateway` | 本地 frpc 没起，或后端 3100 没跑 |
| `curl: (60) SSL certificate problem` | 证书链不完整，用腾讯云的 `_bundle.crt` |
| 微信提示「不在合法域名列表」 | 后台没配 / 配了 `http://` / 配了带路径的地址 |
| 备案被驳回「域名后缀不支持」 | `.cloud` 不在批复列表，换 `.top`/`.cn` |
| 备案被驳回「域名未解析到该 IP」 | 第 2 步 A 记录没加或没生效 |
| 小程序能登录但图片不显示 | 头像走同域名，检查 `/couple/uploads/` 是否被 nginx 拦截 |

---

## 过渡期方案

备案没下来之前，代码侧已经能用 `tunnel.ps1` 出临时公网地址（H5 和开发者工具可用），只是填不进微信白名单。

同时可以把 `jorlin.cloud` 的 NS 改到 Cloudflare，用 CF 命名隧道拿到 `https://jorlin.cloud` 的 HTTPS 地址——但**备案审核期间不建议**，接入商核验发现域名解析不在其服务器上会影响备案。
