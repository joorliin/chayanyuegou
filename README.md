# 茶颜小馆

茶饮小店点单小程序 + 简易门店后台。原生微信小程序、Vue 3、NestJS、PostgreSQL；用积分下单，没有真实支付和发货。

## 运行

需要 Node.js 22+。

```sh
cd platform
npm ci
npm run build
npm start
```

- 浏览器体验：http://localhost:3100/couple/
- 门店后台：http://localhost:3100/couple/admin/
- 本地默认 PGlite 持久化数据库，无需单独安装 PostgreSQL。

小程序端使用微信登录，头像与昵称通过 `chooseAvatar` 和 `type="nickname"` 授权后上传到服务端。积分用于点单，每日签到领取，取消订单原数退回。

- [启动、微信配置与部署](docs/QUICKSTART.md)
- [让公网能用：H5 直链 / 固定域名 / 小程序备案](docs/PUBLISH-PUBLIC.md)
- [只有小程序入口的最短路径](docs/WECHAT-ONLY-PATH.md)
- [固定公网域名](docs/FIXED-DOMAIN.md)
- [产品、架构、接口与边界](docs/IMPLEMENTATION.md)

门店后台按需求不设置鉴权；微信真机登录需要配置 AppID、AppSecret 与 HTTPS 合法域名。生产部署使用 compose.yaml 与 deploy/nginx-location.conf，共用域名和 /couple/ 路径。

## 验证

```sh
cd platform
npm test
npm run test:ui
```

浏览器测试自动启动独立服务，使用临时数据库并在结束后清理，不影响本地门店数据。
