# 茶颜悦狗：实现与维护说明

## 已实现的产品

情侣互动菜单、左侧分类、搜索、项目详情、购物车、订单确认、虚拟爱心币余额与每日领取；双方接单、承诺确认、取消退币；券包与一次性用券；双方记录；昵称和邀请码绑定；许愿墙、祈福墙、本人可见的出气筒。简易管理端提供分类和项目新增/编辑/上下架/排序/价格/库存/限购，用户余额调整、订单处理、统计、操作日志和基础配置。

菜单种子含抱抱续杯、偏爱特调、月下散个步、双人放映室、今日我掌勺、烦恼寄存处、一封手写喜欢、约会由你定。全部是互动约定，无真实商品交付。

## 技术选择

- 微信端沿用原生 JavaScript + WXML + WXSS，不依赖商城组件即可运行。入口为 `pages/couple/index`，确认页为 `pages/couple/checkout/index`。
- Vue 3 + Element Plus 提供浏览器体验与轻量后台，共用同一 API。后台无需登录。
- NestJS + TypeScript：与前端语言一致，DTO 通过 Zod 做白名单和整数校验；便于维护这个轻量项目，故没有选 Spring Boot。
- PostgreSQL；本地使用 PGlite（同源嵌入式 PostgreSQL）保存到 `platform/.data`，生产使用 `pg` 连接独立 PostgreSQL。
- NestJS 托管生产前端构建。`/couple/` 为体验页，`/couple/admin/` 为后台，`/couple/api/` 为接口；通过商城现有 Nginx 同域转发。

## 数据和一致性

为两人小馆和简易管理的规模，采用一个版本化 JSONB 聚合，物理表 `couple_store(id, version, data, updated_at)`。`data` 包含 users、categories、products、orders、coupons、entries、events、logs、config。不是浏览器假数据：所有业务写入真实 SQL 事务，界面刷新、进程重启后保留。

所有修改 `BEGIN → SELECT ... FOR UPDATE → 校验/变更 → UPDATE → COMMIT`。失败 ROLLBACK。服务端重算价格；客户端不能传金额。订单保存项目名称、分类、价格快照，后续修改商品不改变历史。库存、余额、订单、流水原子更新。

这是刻意简化的低并发结构，不是大型商城表结构。所有写操作串行化，读取完整聚合。若扩展为大量情侣用户，应拆分关系表、按用户/库存行锁定、给订单请求号加联合唯一约束、加入分页和归档。不要把此结构当作高吞吐方案。

## 订单和用券规则

`pending → accepted → completed`。买方送出、扣币和占库存；对方接下；对方确认承诺后按份数生成互动券。`completed` 表示承诺已兑换成券，不代表线下活动已经履行。持券者与另一半约好后点击使用，生成双方记录。

`pending / accepted → cancelled` 双方或管理员均可取消；余额、库存原数退回一次。已完成订单不可取消。优惠券只允许从 available 到 used，重复操作不重复记账。没有真实微信支付、充值、提现、收货地址、物流或发货 API。

订单创建以 `userId + requestId` 幂等，校验同一请求内容；弱网失败保存购物车、备注和请求号以便原样重试。每日限购累计当天非取消订单，时间按 Asia/Shanghai。每日赠币也按上海自然日核算。

## 身份与运行边界

按需求不实现鉴权：没有密码、JWT 或管理员会话。微信登录用服务器 `jscode2session` 验证 code 并映射 openid，不返回 openid 或 session_key。业务接口以 userId 选择身份；它并不是身份授权机制，知道 userId 即可调用该用户接口。后台 URL 同样无访问限制。因此「出气筒仅自己可见」是正常页面与身份过滤的产品行为，不是防伪造身份的安全隔离。

微信用户第一次登录得到初始爱心币与随机邀请码。另一方用邀请码建立互相唯一的配对，不允许自己配对或覆盖已有配对。演示模式的「小茶 / 小狗」已互相绑定，余额各 520；生产禁用演示入口，使用新的 PostgreSQL 库。公开上线若改变“无需鉴权”的要求，需要补会话校验，不能只隐藏按钮。

## 插画与视觉

以茶馆菜单的排版、分类和结算结构为参考，使用纸白、浅茶绿、深墨绿与少量赭色印章，楷体标题、系统中文正文。产品名按需求为「茶颜悦狗」。8 张小狗插画由 `platform/scripts/art.mjs` 原创矢量绘制，无下载或复制其他品牌素材。PNG 位于 `assets/couple`，SVG 位于 `platform/web/public/art`；修改 SVG 后运行 `node scripts/rasterize.mjs` 重新生成小程序资源。

design-taste-frontend 的 app 样式采用 Accent ladder，seed 1137524009；品牌色映射到浅底与深色操作按钮。页面以「今天点哪一份偏爱」为中心，签名元素是一起喝茶的小狗；管理端以「今天供应什么」为中心，以直接编辑表格为主。

## 关键接口

| 方法 | `/couple/api/` 后的路径 | 用途 |
|---|---|---|
| GET | health、catalog | 健康检查、菜单配置 |
| POST | login | demo 角色或微信 code 登录 |
| GET | profile?userId=… | 用户、另一半、订单、券、墙、流水 |
| POST | profile/:uid | 修改昵称 |
| POST | pair/:uid、claim/:uid | 绑定、每日赠币 |
| POST | orders/:uid | 创建订单（含 UUID requestId） |
| POST | orders/:uid/:oid | accept / complete / cancel |
| POST | coupons/:uid/:cid | 一次性使用互动券 |
| POST | entries/:uid、entries/:uid/:eid | 发布、回应、实现、删除便笺 |
| GET | admin | 管理数据及聚合统计，不返回私密墙 |
| PATCH | admin/:kind/:id | categories / products / users / config；新增 id=new |
| POST | admin/orders/:oid | 管理员处理订单，记录操作日志 |

## 验证范围

`platform/tests/domain.test.ts` 覆盖完整状态机、重复请求、并发扣币/库存、失败回滚、日限购、签到、私密便笺过滤、绑定、后台日志、休息开关和持久化重启。`platform/tests/browser.mjs` 验证双方下单接单用券、许愿、出气筒、后台写入后刷新和 1440/768/390 响应式。

本机微信开发者工具自带的 WXML/WXSS 编译器和 JavaScript 语法检查已通过。微信真机登录、模拟器全量运行、线上 PostgreSQL 容器及实际商城反向代理仍须在对应运行环境验证；本地浏览器测试不能代替微信真机验收。


