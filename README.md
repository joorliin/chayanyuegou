# 茶颜悦狗

情侣专属娱乐互动小程序 + 简易后台。原生微信小程序、Vue 3、NestJS、PostgreSQL；仅用虚拟爱心币，没有真实支付和发货。

## 运行

需要 Node.js 22+。

```sh
cd platform
npm ci
npm run build
npm start
```

体验入口：http://localhost:3100/couple/

管理端：http://localhost:3100/couple/admin/

本地默认 PGlite 持久化数据库，无需单独安装 PostgreSQL。初始体验角色为「小茶 / 小狗」，可在「我的小馆」切换双方，完成点单、接单、生成券与用券。

- [启动、微信配置与部署](docs/QUICKSTART.md)
- [让公网能用：H5 直链 / 固定域名 / 小程序备案](docs/PUBLISH-PUBLIC.md)
- [产品、架构、接口与边界](docs/IMPLEMENTATION.md)
- [原商城模板说明](README.template.md)

后台按需求不设置鉴权；微信真机登录需要配置 AppID、AppSecret 与 HTTPS 合法域名。生产部署使用 compose.yaml 与 deploy/nginx-location.conf，与商城共用域名和 /couple/ 路径。

## 验证

```sh
cd platform
npm test
npm run test:ui
```

浏览器测试自动启动独立服务，使用临时数据库并在结束后清理，不影响本地小馆数据。微信原生页面编译可执行 `npm run check:native`。

