# 本地运行茶颜悦狗

需要 Node.js 22+。原机器默认 Node 16 太旧；本次使用已安装的 `D:\nvm\v24.0.0\node.exe`。

```powershell
$env:Path = 'D:\nvm\v24.0.0;' + $env:Path
cd D:\Test\CHADOG\platform
npm ci
npm run build
npm start
```

- 浏览器体验：`http://localhost:3100/couple/`
- 简易后台：`http://localhost:3100/couple/admin/`
- API 健康：`http://localhost:3100/couple/api/health`
- 开发热更新：`npm run dev`，打开 `http://localhost:5173/couple/`。
- 业务测试：`npm test`。`npm run test:ui` 自动启动独立服务和临时数据库，验收完成后清理；无需启动主服务。`npm run check:native` 使用本机微信编译器检查原生页面，可用 WECHAT_COMPILER_DIR 指定编译器目录。

首次启动自动建表和菜单，默认体验模式。去「我的小馆」以小茶入座；点单后去「我的小馆」切换另一半，接下并确认承诺，再切回小茶使用券。数据保存在 `.data`。无需另装本地 PostgreSQL。

## 微信开发者工具

导入项目根目录 `D:\Test\CHADOG`，使用你自己的 AppID，启动页面 `pages/couple/index`。现有配置中的 AppID 未改动。新页面不依赖 TDesign，旧商城页面已从 app.json 路由移除，源码留作参考，打包忽略旧页面及 platform 目录。

当前开发配置已关闭本地域名校验，`config/couple.js` 可使用 `http://127.0.0.1:3100/couple/api`。真机将地址改为电脑局域网 IP 并保证可达。正式版必须使用你配置的 HTTPS request 合法域名。

真实微信登录：将 `config/couple.js` 的 `demoMode` 改为 false；复制 `platform/.env.example` 为 `.env`，设置 `DEMO_MODE=false`、`WX_APP_ID`、`WX_APP_SECRET`。AppSecret 只放服务端，勿提交。服务端 AppID 与小程序 AppID 必须一致。

## 跟商城同域部署

项目当前没有已有商城后端或部署域名，因此提供可合并的配置，不会替换商城部署。

1. 在根目录供 Compose 读取的 `.env` 中填写 `COUPLE_DB_PASSWORD`、`WX_APP_ID`、`WX_APP_SECRET`。密码应为 URL 可安全表示的字符串，或改用已正确编码的数据库 URL。
2. `docker compose up -d --build`。生产自动禁止 demo 模式和嵌入数据库。
3. 将 `deploy/nginx-location.conf` 的 location 加入商城现有 `server {}`。保持 `/couple/` 前缀；`proxy_pass` 端口后不要加 `/`。
4. 后台从 `https://商城域名/couple/admin/` 访问。小程序 API 使用 `https://商城域名/couple/api`，在微信后台将该域名加入 request 合法域名。
5. 定期备份 PostgreSQL；升级前备份 `couple_store`。仅后台无鉴权，业务接口也没有会话权限，符合本次明确需求，适用于受信任的小规模使用。

数据结构、状态机和接口见 [IMPLEMENTATION.md](IMPLEMENTATION.md)。

