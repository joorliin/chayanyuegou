# 云开发部署：让别人用你的小程序

## 为什么云开发能绕过备案

小程序里的 `wx.request` 受**服务器域名白名单**约束（必须 HTTPS + 已备案）。
但 `wx.cloud.callFunction` 走的是**微信自己的内部链路**，不经过 `request` 白名单，所以：

| 场景 | 云开发 | 自建 HTTP |
|---|---|---|
| 开发者工具 | ✅ | ✅ |
| 真机预览 | ✅ | 视 urlCheck |
| **体验版（别人手机）** | ✅ | ❌ 需备案域名 |
| 正式版 | ✅ | ❌ 需备案域名 |

代价：**数据从你电脑搬到腾讯云**，云开发基础版约 ¥19.9/月。

---

## 一、创建环境

1. 微信开发者工具 → 云开发 → 开通
2. 记下**环境 ID**，形如 `chayan-yuegou-1a2b3c`
3. 填进 `config/couple.js`：

```js
cloudEnv: "chayan-yuegou-1a2b3c",
cloudMode: true,
```

---

## 二、部署云函数

1. 微信开发者工具里能看到 `cloudfunctions/couple` 目录（`project.config.json` 已配 `cloudfunctionRoot`）
2. 右键 `couple` 目录 → **上传并部署：云端安装依赖**
3. 等待完成，云开发控制台 → 云函数 能看到 `couple`

云函数包含的接口：`login / catalog / profile / profile-update / claim / order / order-action / entry / entry-action / admin / admin-order / admin-save`。

---

## 三、建集合（关键）

云开发控制台 → 数据库 → **创建集合** `store`

**权限设置**：选「**仅创建者可读写**」或「所有用户不可读写」。
云函数用管理员身份运行，不受这个权限限制；设成公开反而让别人能直接读你的数据。

首次调用云函数会自动写入种子数据（分类 + 12 个商品）。

---

## 四、跑通

1. 小程序重新编译
2. 「我的」→ 微信登录（云函数直接用 `OPENID` 建号，不需要 code 和 AppSecret）
3. 点单 → 订单 → 后台接单

验证：云开发控制台 → 数据库 → `store` → `state` 文档，能看到 `users`、`orders`、`entries` 在增长。

---

## 五、给别人用（体验版）

1. 开发者工具「上传」→ 公众平台「版本管理」→ 设为**体验版**
2. 「成员管理」→ 添加对方微信号为**体验成员**（上限 15 人）
3. 把体验版二维码发给他

**不需要备案、不需要服务器、不需要域名。** 这是他手机能用的最短路径。

---

## 六、头像与昵称

- 头像：`wx.cloud.uploadFile` 传到云存储，`user.avatar` 存 `cloud://` fileID，`<image src="{{fileID}}">` 直接渲染
- 昵称：`<input type="nickname">` 真机上点一下，键盘上方选「使用微信昵称」

HTTP 模式下头像走 base64 上传 `.data`，云开发模式自动切成云存储，代码里用 `resolveAvatar()` 统一处理两种地址。

---

## 七、要不要迁历史数据

现在本地库是刚重建的测试数据，**建议不迁**，云函数会自动建新库。

如果确实要迁：

1. 本地导出（`platform` 目录下，后端需先停掉以释放 `.data`）：

```powershell
cd D:\Test\CHADOG\platform
node scripts\export-state.mjs
# 生成 store-import.jsonl
```

2. 云开发控制台 → 数据库 → `store` → 导入 → 选择 `store-import.jsonl` → 冲突处理选「Insert」

---

## 八、和本地后端的关系

| 端 | 走什么 | 数据在哪 |
|---|---|---|
| 小程序 | `wx.cloud.callFunction` | 云数据库 |
| H5 `/couple/` | HTTP → 本地 3100 | 本地 PGlite |

两套数据**互不相通**。要统一的话，把 H5 也改成调云开发的 HTTP API（云函数可开 HTTP 访问服务），或者干脆只保留小程序。

`cloudMode: false` 就切回 HTTP 模式，代码不用动。

---

## 九、成本与限制

- 基础版 ¥19.9/月，含一定调用量与存储
- 云函数单次执行 20s，数据库单次查询 1000 条
- 单文档上限 16 MB —— 整个 `State` 存一条文档，小店数据量远达不到
- 并发写同一文档时没有事务保护（云开发事务对单文档可用，但当前实现是简单的读-改-写）。两个人点单的场景可忽略

---

## 十、排错

| 现象 | 处理 |
|---|---|
| `cloud init error` | `cloudEnv` 填错，或环境未开通 |
| 云函数 404 | 没上传部署，或部署时没选「云端安装依赖」 |
| `collection not exists` | `store` 集合没建 |
| 登录后积分不变 | 集合权限设成了公开导致写失败，改成「仅创建者可读写」 |
| 头像不显示 | `cloud://` 地址需要小程序端渲染，H5 不支持 |
| 真机预览白屏 | 基础库 < 2.2.3，或没执行 `wx.cloud.init` |
