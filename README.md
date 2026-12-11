# DataV Studio · 可配置可视化大屏

React + Node.js + 本地 SQLite 的大屏搭建工具。**画布、基础图形、图表组件全部用 Canvas 2D 手写实现**,不依赖 ECharts / AntV / Fabric / Konva 等任何图表或绘图库;图层、缩放旋转、吸附对齐、框选、撤销重做等编辑器能力也是自己实现的。

> 开箱即用:第一次启动会自动建库、写入演示数据表和一屏「智慧园区 · 运营数据总览」。

![大屏预览](docs/preview.png)

| 编辑器 | 图层与数据绑定 |
| --- | --- |
| ![编辑器](docs/editor.png) | ![图层与数据](docs/layers-data.png) |

---

## 快速开始

```bash
npm install          # 安装依赖
npm run dev          # 开发模式:API(3377) + Vite(5273)
# 浏览器打开 http://localhost:5273
```

生产模式:

```bash
npm run build        # 类型检查 + 打包到 dist/
npm start            # http://127.0.0.1:3377  (同一个 Node 进程同时提供 API 和静态页面)
```

环境要求:Node.js ≥ 22(用到内置 `node:sqlite`,无需编译原生模块),现代浏览器(Chrome / Edge / Safari)。

> 如果你的机器上 `~/.npm` 缓存目录有 root 权限残留导致 `npm install` 报 `EPERM`,可以改用本地缓存:
> `npm install --cache ./.npm-cache`

---

## 功能一览

**编辑器**
- 拓扑图:节点可换自定义图片(上传即用)、形状/大小/标签位置可调;连线可单独设颜色、粗细、实虚线、箭头与流动光点,告警故障自动高亮;节点与连线在弹窗里可视化维护
- 23 种组件:矩形 / 椭圆 / 直线 / 文本 / 图片 / 分组 + 指标卡 / 柱状图 / 折线图 / 环形图 / 雷达图 / 仪表盘 / 表格 / 进度条 / 滚动列表 / **拓扑图** / **漏斗图** / **散点图** / **词云** / **水波球** / **翻牌数字** / **状态灯** / 时钟 / 科技面板
- 多图层:新建 / 重命名 / 显隐 / 锁定 / 排序 / 不透明度 / 混合模式;元素可在图层间移动
- 变换:拖动、8 向缩放(Shift 等比)、旋转(Shift 吸附 15°)、方向键微调、多选对齐与等距分布
- 吸附:元素边/中线与画板边/中线互吸,可切网格吸附,拖动时显示洋红参考线
- 编辑:框选、复制粘贴、层级上下移、撤销重做(连续输入自动合并为一步)
- 清空:工具栏「清空」一键清空画布(带确认,可撤销),图层面板可单独清空某一层
- 素材市场:独立页面 `#/market`(列表页右上「素材市场」进入),**默认自动导入**(页头开关可关):打开模板详情会把里面的素材图全部下到本地库、翻图标页会自动收当前页图标,已导入的按来源/文件名去重不会重复下载;两个页签:
  - 大屏模板:`GET /api/market` 代理公开模板库(缓存 10 分钟),分类/关键词筛选,一键把缩略图入库;**「详情」**走 `POST /api/market/detail`(`/api/data/v/get`),把模板里用到的设备图/底图抽出来(按用量去重),可单张或全部导入素材库
  - **一键应用**:`POST /api/market/apply` 把模板整屏转换成我们的 `SceneDoc`(图片 / 文本 / 折线管路 / 形状 / 组合展开,按 origin 归一化并裁掉页面外图元),图片自动下到本地 assets,落库成一张新大屏并直接打开编辑
  - 设备图标:`GET /api/market/icons` 代理 1460 个元件/设备 SVG 图标(14 个分类,服务端缓存 30 分钟),点一下转成 SVG 存进本地素材库;深色底上自动把黑色描边改成浅色
  - 素材库弹窗里也有「素材市场」页签(大屏模板图 / 设备图标),选中即入库并直接套用
  - **全部下载到本地**:`POST /api/market/import-all` + `GET /api/market/import-status`,把 1460 个图标、113 张模板缩略图、741 张模板内设备图一次搬到本地(按来源去重、可增量重跑)
- 发布:`/p/<大屏ID>` 是干净的观看地址,打开就是整屏预览,**没有任何按钮/工具栏**,可直接分享或嵌 iframe;编辑器工具栏和预览页右上角都有「发布」按钮(可复制链接)。发布页默认**拉伸铺满**窗口(不留黑边、不裁内容),`?fill=contain` 改成完整显示(留边),`?fill=cover` 等比铺满(裁掉超出的两侧)
- 动图:图片节点支持 GIF / APNG / 动态 WebP。canvas 的 drawImage 只画第一帧,所以动图会在画布上叠一层真实 `<img>`(位置/旋转/透明度跟随画布变换),编辑器和预览/发布页都会动
- 铺满画布:导入的模板自动等比缩放到画布内居中(字号/描边同步缩放);老的大屏可点工具栏「铺满画布」一键处理,⌘Z 可撤销
- 图片素材:`GET /api/assets` 素材库;**图片存 `data/assets/` 文件,SQLite 只存元数据(id / 名称 / mime / 路径 / 大小 / 来源)**,老库启动时自动把 base64 搬到磁盘并 VACUUM;`GET /api/assets/stats` 看总量与目录 + `POST /api/assets/import` 从网址导入(服务端下载后落本地,不受跨域/外链失效影响);拓扑节点、图片组件、画布背景都从这里选图
- 画布背景:纯色 / 线性渐变 / 图片(可铺满 + 遮罩),未选中元素时在右侧设置
- 组合:工具栏「组合 / 解组」按钮 + ⌘G / ⇧⌘G 快捷键;组可整组拖动、缩放(子元素等比跟随)、旋转;双击组内元素或 Alt + 点击进入组,图层面板能展开看组内清单并单独选中、改名、显隐、删除;选中的组内元素可直接在画布上单独拖动,组会自动包住内容
- 视图:标尺、网格、缩放(⌘ 滚轮 / 按钮 / 适应屏幕)、空格拖动平移
- 数据:每个组件可绑定「数据集」(SQL 或模拟),设置轮询刷新间隔,数据面板里有字段映射和实时预览
- 悬停解释:鼠标停在组件库、图层、元素或画布上的对象上,弹出说明卡——它是什么、常见用法、尺寸 / 数据绑定 / 显隐锁定等当前状态
- 保存:防抖自动保存 + ⌘S 手动保存;乐观锁版本号,多标签页互不覆盖;列表页缩略图由同一套引擎离屏渲染

**大屏预览**
- 等比缩放自适应、留黑边居中,支持全屏(F),Esc 退出
- 数据组件按各自配置的间隔轮询,曲线/扫描线/时钟/滚动列表持续动画

---

## 目录结构

```
datav/
├── server/                 Node.js API(Express + node:sqlite)
│   ├── convert.js          模板转换:le5le 拓扑文档 → 本项目的 SceneDoc
│   ├── assets.js           图片落盘:data/assets/ + 老数据迁移/清理
│   ├── importer.js         素材市场全量下载(图标 / 缩略图 / 模板内素材)
│   ├── index.js            路由:大屏 CRUD、数据集 CRUD/执行、图片上传、静态托管
│   ├── db.js               SQLite 连接、建表、演示数据
│   ├── query.js            只读 SQL 执行、模拟数据生成器、表结构自省
│   └── demo.js             演示大屏文档 + 演示数据集(纯数据,不含渲染逻辑)
├── web/
│   ├── index.html
│   └── src/
│       ├── types.ts        场景文档类型系统(唯一数据契约)
│       ├── api.ts          REST 客户端
│       ├── router.ts       hash 路由
│       ├── engine/         画布引擎(与 React 完全解耦)
│       │   ├── geometry.ts 变换矩阵、包围盒、命中、吸附
│       │   ├── paint.ts    渐变/圆角/阴影/描边绘制
│       │   ├── text.ts     中英混排换行、测量、截断、数字格式化
│       │   ├── env.ts      渲染上下文(数据、主题、图片缓存、动画时钟)
│       │   ├── render.ts   场景渲染管线 + 选择框/参考线/标尺
│       │   ├── hit.ts      命中测试(支持旋转、分组递归、框选)
│       │   ├── registry.ts 组件注册表 + 默认属性 + 组件库元数据
│       │   └── nodes/      每个组件的 Canvas 绘制实现(basic / charts / widgets / deco / extra)
│       │       ├── basic.ts   矩形/椭圆/直线/文本/图片
│       │       ├── charts.ts  柱状/折线/环形/雷达
│       │       ├── widgets.ts 指标卡/仪表盘/表格/进度条/滚动列表/时钟
│       │       ├── deco.ts    面板边框/主标题/四角/扫描线/点阵/光环
│       │       └── shared.ts  坐标轴、图例、网格线、入场动画等公共绘制
│       ├── store/
│       │   ├── editor.ts   编辑器状态机(文档、历史、选择、图层操作)
│       │   └── data.ts     数据集运行时缓存
│       ├── components/     React UI(工具栏/组件库/图层面板/属性面板/数据源弹窗)
│       ├── pages/          列表页 / 编辑器 / 预览页
│       └── styles.css      设计令牌与全部样式
├── scripts/
│   ├── migrate-sqlite-to-mysql.mjs  一次性把旧 SQLite 数据搬到 MySQL
│   └── dev.mjs            同时拉起 API 与 Vite,带前缀日志
├── data/datav.db           旧的 SQLite 文件(已迁移到 MySQL,可删)
├── web/public/assets/      图片素材文件(按 id 命名,前端静态资源,已 gitignore)
└── vite.config.ts
```

---

## 核心设计

### 1. 数据契约:一份 JSON 描述整个大屏

`web/src/types.ts` 是唯一契约。一份大屏文档就是:

```ts
ScreenDoc {
  width, height, background, theme,
  layers: Layer[]              // 数组顺序 = 绘制顺序,最后一个在最上层
}
Layer { id, name, visible, locked, opacity, blend, nodes: SceneNode[] }
SceneNode {
  id, kind, name,
  x, y, w, h, rotation,        // 逻辑像素,原点在画布左上角
  opacity, visible, locked,
  style: { fill, stroke, radius, dash, shadow, glow },
  props: {...},                // 按 kind 解释的组件专属配置
  data?: { mode, datasetId, refreshMs, params },
  animation?: { enter, loop, duration, delay },
  children?: SceneNode[]       // 仅 group
}
```

整篇文档存进 SQLite 的 `screens.doc`(TEXT 列),所以「可配置」本质上就是改这份 JSON。新增组件不需要动数据库。

### 2. 渲染管线

`renderStage(ctx, doc, viewport, env, opts)` 一次调用画完整帧:

1. 清屏 → 应用视口 `translate(pan) · scale(zoom)`
2. 画板投影 + `clip` 到画板矩形(内容不会溢出到大屏外面)
3. 背景(纯色/线性/径向渐变/图片)
4. 网格(缩小到一定程度自动只画主网格线,避免糊成一片)
5. **按图层顺序**逐个图层:`globalAlpha *= layer.opacity`、设置混合模式,再逐节点绘制
6. 每个节点:平移到中心 → 旋转 → 平移到左上角 → 应用入场动画(位移/缩放)→ 调用该组件的绘制函数。组件内部只关心 `(0,0,w,h)` 的局部坐标系
7. 叠加层(仅编辑器):选择框、手柄、尺寸标注、参考线、框选框、标尺

关键点:**组件绘制函数是纯函数**(`ctx, node, env`) => void,不含任何 React/状态依赖,所以同一套代码既用于编辑器画布,也用于预览页,还用于列表页缩略图的离屏渲染。

### 3. 图层

- 图层是有序容器,`layers[n-1]` 在最上面;`nodes` 数组末尾的元素同样在最上面。
- 命中测试从最上层图层、最上层节点**倒序**遍历,第一个命中的就是目标(所以上层元素自然遮挡下层)。
- 透明/锁定图层直接跳过;`locked` 的元素不可选中 —— 演示大屏里的「扫描线」「四角定位」就是锁定的全屏装饰,否则会挡住下面所有组件。
- 分组(`group`)持有子节点,子节点坐标相对分组原点,渲染时递归;缩放分组会按比例缩放子节点。

### 4. 命中测试与坐标变换

节点可能是旋转的,所以不能只用包围盒判断:

```ts
worldToLocal(node, p)  // 世界坐标 → 节点局部坐标(先平移到中心、反向旋转、再平移回左上角)
pointInNode(node, p)   // 局部坐标落在 [0,w]×[0,h]
pointInEllipse(...)    // 椭圆用归一化方程精确判断
distToSegment(...)     // 直线按点到线段距离判断
```

`hitTest` 返回 `path`(从图层根到最深节点的 id 链):默认选中 `path[0]`(分组整体),按住 Alt 选中 `path[last]`(分组内的元素)。

### 5. 缩放 / 旋转的数学

拖动控制点时不能简单改宽高,否则旋转过的元素会跑偏。做法是:

1. 记下对角(锚点)在**世界坐标**中的位置;
2. 把指针换算回元素局部坐标,得到新的宽高;
3. 反解出新的 `x, y`,使锚点在世界坐标里保持不动:

```
center = anchorWorld - R(anchorX - w/2, anchorY - h/2)
x = center.x - w/2,  y = center.y - h/2
```

旋转手柄则绕中心计算角度差,Shift 时吸附到 15° 的整数倍。

### 6. 吸附

拖动时用选区包围盒的 6 条参考线(左中右、上中下)与其他元素、画板的同名参考线比较,阈值 `6 / zoom` 逻辑像素;命中最小距离后整体平移对齐量,并把命中的参考线画出来。

### 7. 动画与实时

- 渲染循环用 `requestAnimationFrame`,每帧从 store 读最新状态,React 不参与逐帧渲染,所以拖拽/动画不掉帧。
- `env.ageOf(nodeId)` 记录节点首次出现的时刻,入场动画据此计算进度;预览页打开即播放。
- 数据组件从 `useDataStore` 拿 `DataFrame`,按各自 `refreshMs` 轮询;0 表示不刷新。

---

## 数据层

### SQLite 表

| 表 | 用途 |
| --- | --- |
| `screens` | 大屏:`doc`(JSON)、`version`(乐观锁)、`thumbnail`(base64) |
| `datasets` | 数据集:`type` = `sql`(只读 SQL)或 `sim`(服务端模拟) |
| `assets` | 上传的图片(base64) |
| 演示表 | `traffic_hourly`、`region_sales`、`device_status`、`alert_stream`、`service_health` |

演示表只在首次启动时写入,之后就是普通业务表 —— 你可以直接改它们,大屏上绑定的图表会自动跟着变。

### 数据集

- **SQL 模式**:只能执行 `SELECT` / `WITH`。服务端会剥掉注释后校验首关键字、拒绝多语句和写操作关键字,并自动补 `LIMIT`;返回 `{ columns, rows }` 并推断列类型。
- **模拟模式**:服务端用「双正弦基线 + 随机扰动」生成一组会滚动的曲线,用来演示实时刷新,不用建表。

`POST /api/datasets/:id/run` 每次调用会把模拟数据整体左移一格并追加新点,所以预览页里曲线是真的在流动。

### REST API

```
GET    /api/health
GET    /api/screens                 列表(含图层数/元素数)
POST   /api/screens                 { name, width, height, template }
GET    /api/screens/:id             含完整 doc
PUT    /api/screens/:id             { doc, version, thumbnail }  ← 版本不一致返回 409
PATCH  /api/screens/:id             { name, thumbnail }
POST   /api/screens/:id/duplicate   深拷贝并重新生成所有 id
DELETE /api/screens/:id

GET    /api/datasets                POST / PUT / DELETE
POST   /api/datasets/:id/run        → { columns, rows, fetchedAt }
POST   /api/query                  { sql } 临时查询(数据源弹窗的「试运行」)
GET    /api/meta/tables            表结构自省

POST   /api/assets                  { name, mime, data:base64 } → { url }
GET    /api/assets/:id
```

---

## 常用操作

| 操作 | 快捷键 / 方式 |
| --- | --- |
| 撤销 / 重做 | `⌘Z` / `⌘⇧Z` |
| 保存 | `⌘S`(不按也行,停手 1.2s 自动保存) |
| 复制 / 粘贴 / 复制一份 | `⌘C` / `⌘V` / `⌘D` |
| 全选 / 取消选择 | `⌘A` / `Esc` |
| 组合 / 取消组合 | `⌘G` / `⌘⇧G` |
| 微调位置 | 方向键(`⇧` 一次 10px) |
| 上移 / 下移一层 | `]` / `[` |
| 缩放视图 | `⌘滚轮`,或 `⌘=` / `⌘-` / `⌘0` 适应屏幕 |
| 平移视图 | 空格 + 拖动,或滚轮/触控板双指 |
| 选中分组内的元素 | `Alt` + 点击 |
| 双击文本框 | 就地编辑文字 |

---

## 二次开发

### 新增一个组件

1. 在 `web/src/types.ts` 的 `NodeKind` 里加一个类型名;
2. 在 `web/src/engine/nodes/*.ts` 里写绘制函数 `(ctx, node, env) => void`,**只画 `(0,0,w,h)` 内的内容**;
3. 在 `web/src/engine/registry.ts` 注册到 `RENDERERS`、`PALETTE`,并补充默认属性 `DEFAULT_PROPS`(可选 `defaultStyleFor`);
4. 想让它可调,在 `web/src/components/Inspector.tsx` 的 `KindProps` 里加一组表单。

绘制函数能拿到:
`env.data`(数据集缓存)、`env.theme`(大屏主题色)、`env.ageOf(id)`(入场进度)、`env.t`(动画时钟)、`env.image`(图片缓存)、`env.scale`(当前缩放,用于画 1px 细线)。

### 数据存储(MySQL)

结构化数据(大屏 / 数据集 / 素材元数据)存在 MySQL,连接信息优先级:`DATAV_MYSQL_HOST` 等环境变量 > `data/mysql.json`(可参考 `data/mysql.json.example`) > 默认 `127.0.0.1:3306/datav`。

- 首次启动自动建库建表(`server/db.js` 的 `initSchema`),并灌入演示表;
- 从旧 SQLite 版本升级:`node scripts/migrate-sqlite-to-mysql.mjs`(可重复执行,已存在的行跳过);
- 图片素材是**文件**:存在 `web/public/assets/`,数据库只存路径/大小/来源,前端可直接用 `/assets/<文件>` 访问,也保留 `/api/assets/<id>` 接口。

### 部署

`npm run build && npm start` 后,一个 Node 进程同时提供 API 和静态页面,反代到 80/443 即可。备份 = MySQL 里的 `datav` 库 + `web/public/assets/` 目录。

---

## 已知取舍

- 文本不支持富文本分段样式(整段一种字体/颜色),换行是自绘的基于字符宽度测量。
- 图片只支持外链或上传到本地库,没有裁剪工具。
- 分组缩放是「按比例缩放子节点」,不改变子节点自身的旋转中心,极端旋转嵌套下精度可能略有偏差。
- 撤销栈存整份文档快照(上限 80 步),对单屏体量足够;更大规模应改成增量补丁。
- 没有权限体系,默认是本机单人使用。
