/**
 * 演示大屏的文档工厂 —— 与前端 SceneDoc 结构完全一致。
 * 手工编排,用来证明「可配置」:所有元素都是可拖动、可改数据的普通节点。
 */

const uid = (p) => `${p}_${Math.random().toString(36).slice(2, 9)}`

const COLORS = {
  cyan: '#33E1ED',
  blue: '#3D8BFF',
  purple: '#9C6DFF',
  amber: '#FFB454',
  green: '#3DDC97',
  red: '#FF6B6B',
}

const baseStyle = (over = {}) => ({
  fill: { type: 'none' },
  stroke: { type: 'none' },
  strokeWidth: 1,
  dash: [],
  radius: 0,
  shadow: null,
  glow: null,
  ...over,
})

function node(kind, name, box, props = {}, style = {}, extra = {}) {
  return {
    id: uid(kind),
    kind,
    name,
    x: box.x,
    y: box.y,
    w: box.w,
    h: box.h,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    style: baseStyle(style),
    props,
    data: extra.data,
    animation: extra.animation,
    ...(extra.locked ? { locked: true } : {}),
    ...(extra.children ? { children: extra.children } : {}),
  }
}

const panelStyle = {
  stroke: { type: 'solid', color: 'rgba(61,139,255,0.45)' },
  fill: {
    type: 'linear',
    angle: 90,
    stops: [
      { offset: 0, color: 'rgba(18,42,82,0.62)' },
      { offset: 1, color: 'rgba(9,20,42,0.30)' },
    ],
  },
  radius: 2,
}

const panel = (title, subtitle, box) =>
  node('deco', `面板 · ${title}`, box, {
    variant: 'panel',
    title,
    subtitle,
    accent: COLORS.cyan,
  }, panelStyle)

/* ------------------------------------------------------------------ */

export function buildDemoDoc(id, name = '智慧园区 · 运营数据总览') {
  const W = 1920
  const H = 1080

  /* ---------- 背景层 ---------- */
  const bgLayer = {
    id: uid('layer'),
    name: '背景层',
    visible: true,
    locked: true,
    opacity: 1,
    blend: 'source-over',
    description: '底色 / 光晕 / 点阵网格,整体锁定,避免误选',
    nodes: [
      node('rect', '底色', { x: 0, y: 0, w: W, h: H }, {}, {
        fill: {
          type: 'linear',
          angle: 135,
          stops: [
            { offset: 0, color: '#050C1A' },
            { offset: 0.5, color: '#081426' },
            { offset: 1, color: '#040814' },
          ],
        },
      }),
      node('ellipse', '蓝光晕', { x: 380, y: -260, w: 1200, h: 700 }, {}, {
        fill: {
          type: 'radial',
          stops: [
            { offset: 0, color: 'rgba(61,139,255,0.42)' },
            { offset: 0.55, color: 'rgba(61,139,255,0.10)' },
            { offset: 1, color: 'rgba(61,139,255,0)' },
          ],
        },
      }),
      node('ellipse', '青光晕', { x: -320, y: 520, w: 900, h: 800 }, {}, {
        fill: {
          type: 'radial',
          stops: [
            { offset: 0, color: 'rgba(51,225,237,0.20)' },
            { offset: 1, color: 'rgba(51,225,237,0)' },
          ],
        },
      }),
      node('ellipse', '紫光晕', { x: 1380, y: 480, w: 860, h: 760 }, {}, {
        fill: {
          type: 'radial',
          stops: [
            { offset: 0, color: 'rgba(156,109,255,0.17)' },
            { offset: 1, color: 'rgba(156,109,255,0)' },
          ],
        },
      }),
      node('deco', '点阵网格', { x: 24, y: 108, w: 1872, h: 948 }, {
        variant: 'dotgrid',
        gap: 24,
        dotRadius: 1,
        color: 'rgba(90,160,220,0.20)',
      }),
    ],
  }

  /* ---------- 面板层 ---------- */
  const panels = [
    panel('园区通行趋势', 'PARK TRAFFIC TREND', { x: 24, y: 124, w: 520, h: 296 }),
    panel('区域销售分布', 'REGIONAL SALES', { x: 24, y: 442, w: 520, h: 296 }),
    panel('设备在线率', 'DEVICE ONLINE RATE', { x: 24, y: 760, w: 520, h: 296 }),
    panel('实时业务流量', 'REALTIME TRAFFIC', { x: 564, y: 278, w: 792, h: 480 }),
    panel('实时告警', 'REALTIME ALERTS', { x: 564, y: 780, w: 792, h: 276 }),
    panel('服务健康度', 'SERVICE HEALTH', { x: 1376, y: 124, w: 520, h: 280 }),
    panel('业务占比', 'BUSINESS SHARE', { x: 1376, y: 426, w: 520, h: 300 }),
    panel('区域排行', 'REGION RANKING', { x: 1376, y: 748, w: 520, h: 308 }),
  ]

  const panelLayer = {
    id: uid('layer'),
    name: '面板层',
    visible: true,
    locked: false,
    opacity: 1,
    blend: 'source-over',
    description: '科技感面板边框与标题',
    nodes: panels,
  }

  /* ---------- 数据层 ---------- */
  const dsTraffic = 'ds_traffic'
  const dsRegion = 'ds_region'
  const dsDevice = 'ds_device'
  const dsAlert = 'ds_alert'
  const dsHealth = 'ds_health'

  const kpiCards = [
    ['今日通行', 28642, '人次', 6.8, COLORS.cyan],
    ['在线设备', 1897, '台', 2.1, COLORS.green],
    ['园区能耗', 12.6, '万kWh', -1.4, COLORS.amber],
    ['告警总数', 37, '条', 12.5, COLORS.red],
  ].map(([label, value, unit, trend, accent], i) =>
    node(
      'kpi',
      `指标卡 · ${label}`,
      { x: 564 + i * 202, y: 124, w: 186, h: 132 },
      {
        label,
        value,
        unit,
        decimals: unit === '万kWh' ? 1 : 0,
        trend,
        trendLabel: '较昨日',
        accent,
        sparkline: true,
        aggregate: label === '告警总数' ? 'count' : 'sum',
        valueField: label === '今日通行' ? 'inbound' : label === '在线设备' ? 'online' : undefined,
      },
      {
        fill: {
          type: 'linear',
          angle: 160,
          stops: [
            { offset: 0, color: 'rgba(24,52,96,0.72)' },
            { offset: 1, color: 'rgba(10,22,44,0.42)' },
          ],
        },
        stroke: { type: 'solid', color: 'rgba(61,139,255,0.30)' },
        radius: 2,
      },
      // 在线设备指标卡直接由 device_status 表汇总,证明 KPI 也能吃实时数据
      label === '在线设备'
        ? { data: { mode: 'dataset', datasetId: dsDevice, refreshMs: 10000 } }
        : {}
    )
  )

  const dataLayer = {
    id: uid('layer'),
    name: '数据层',
    visible: true,
    locked: false,
    opacity: 1,
    blend: 'source-over',
    description: '所有图表与指标,KPI、折线、柱状、仪表盘等',
    nodes: [
      ...kpiCards,

      node('lineChart', '通行趋势 · 进/出站', { x: 44, y: 180, w: 468, h: 220 }, {
        xField: 'label',
        valueFields: ['inbound', 'outbound'],
        seriesNames: ['进站', '出站'],
        colors: [COLORS.cyan, COLORS.blue],
        smooth: true,
        area: true,
        showDots: false,
        showLegend: true,
        showGrid: true,
        unit: '人',
      }, {}, { data: { mode: 'dataset', datasetId: dsTraffic, refreshMs: 0 } }),

      node('barChart', '区域销售额', { x: 44, y: 498, w: 468, h: 220 }, {
        categoryField: 'region',
        valueFields: ['amount'],
        colors: [COLORS.blue],
        direction: 'vertical',
        showGrid: true,
        showValues: true,
        barWidthRatio: 0.46,
        unit: '万',
        gradient: true,
      }, {}, { data: { mode: 'dataset', datasetId: dsRegion, refreshMs: 0 } }),

      node('progress', '设备在线率列表', { x: 44, y: 816, w: 468, h: 212 }, {
        labelField: 'device',
        valueField: 'online',
        maxField: 'total',
        colors: [COLORS.cyan, COLORS.green, COLORS.purple],
        barHeight: 8,
        gap: 34,
        showPercent: true,
        showCount: true,
      }, {}, { data: { mode: 'dataset', datasetId: dsDevice, refreshMs: 0 } }),

      node('lineChart', '实时 QPS', { x: 588, y: 334, w: 744, h: 400 }, {
        xField: 'label',
        valueFields: ['ingress', 'egress'],
        seriesNames: ['请求量', '响应量'],
        colors: [COLORS.cyan, COLORS.purple],
        smooth: true,
        area: true,
        showDots: true,
        showLegend: true,
        showGrid: true,
        unit: '次',
      }, {}, { data: { mode: 'dataset', datasetId: 'ds_sim_qps', refreshMs: 3000 } }),

      node('ticker', '告警滚动列表', { x: 588, y: 836, w: 744, h: 192 }, {
        columns: [
          { key: 'level', label: '级别', width: 64 },
          { key: 'source', label: '来源', width: 128 },
          { key: 'message', label: '内容', width: 0 },
          { key: 'happened_at', label: '时间', width: 96, format: 'time' },
        ],
        rowHeight: 34,
        speed: 26,
        maxRows: 6,
        header: true,
        levelColors: { 严重: COLORS.red, 警告: COLORS.amber, 提示: COLORS.cyan },
      }, {}, { data: { mode: 'dataset', datasetId: dsAlert, refreshMs: 0 } }),

      node('gauge', '健康度总分', { x: 1400, y: 176, w: 472, h: 208 }, {
        value: 94.2,
        min: 0,
        max: 100,
        unit: '分',
        label: '综合健康度',
        zones: [
          { to: 60, color: COLORS.red },
          { to: 85, color: COLORS.amber },
          { to: 100, color: COLORS.green },
        ],
        splitNumber: 5,
      }, {}, { data: { mode: 'dataset', datasetId: dsHealth, refreshMs: 0 } }),

      node('pieChart', '业务量占比', { x: 1400, y: 478, w: 472, h: 232 }, {
        categoryField: 'region',
        valueField: 'orders',
        colors: [COLORS.cyan, COLORS.blue, COLORS.purple, COLORS.amber, COLORS.green, COLORS.red],
        innerRadius: 0.62,
        showLegend: true,
        unit: '单',
      }, {}, { data: { mode: 'dataset', datasetId: dsRegion, refreshMs: 0 } }),

      node('table', '区域排行表', { x: 1400, y: 800, w: 472, h: 232 }, {
        columns: [
          { key: 'region', label: '园区', width: 0 },
          { key: 'amount', label: '销售额', width: 96, align: 'right', format: 'number', decimals: 1 },
          { key: 'growth', label: '同比', width: 84, align: 'right', format: 'percent' },
        ],
        header: true,
        rowHeight: 38,
        zebra: true,
        highlightFirst: true,
      }, {}, { data: { mode: 'dataset', datasetId: dsRegion, refreshMs: 0 } }),
    ],
  }

  /* ---------- 装饰层 ---------- */
  const titleNode = node('deco', '主标题', { x: 0, y: 0, w: W, h: 104 }, {
    variant: 'title',
    text: name,
    subtitle: 'SMART PARK OPERATIONS CENTER',
    accent: COLORS.cyan,
    fontSize: 40,
  })

  const clock = node('clock', '时钟', { x: 1680, y: 22, w: 216, h: 60 }, {
    showDate: true,
    showWeek: true,
    accent: COLORS.cyan,
    fontSize: 26,
    align: 'right',
  })

  const decoLayer = {
    id: uid('layer'),
    name: '装饰层',
    visible: true,
    locked: false,
    opacity: 1,
    blend: 'source-over',
    description: '标题、时钟、扫描线等纯装饰元素',
    nodes: [
      titleNode,
      clock,
      node('deco', '扫描线', { x: 24, y: 108, w: 1872, h: 948 }, {
        variant: 'scanline',
        color: 'rgba(51,225,237,0.05)',
        lineWidth: 2,
        gap: 6,
        speed: 46,
      }, {}, { locked: true }),
      node('deco', '四角定位', { x: 12, y: 112, w: 1896, h: 956 }, {
        variant: 'corners',
        color: COLORS.cyan,
        size: 26,
        strokeWidth: 2,
      }, {}, { locked: true }),
    ],
  }

  return {
    id,
    name,
    width: W,
    height: H,
    background: { type: 'solid', color: '#050B17' },
    gridSize: 8,
    showGrid: false,
    theme: {
      primary: COLORS.cyan,
      accent: COLORS.amber,
      text: '#E8F6FF',
      subText: '#7C9BB8',
      grid: 'rgba(51,225,237,0.22)',
    },
    layers: [bgLayer, panelLayer, dataLayer, decoLayer],
  }
}

export function buildBlankDoc(id, name = '未命名大屏') {
  const layer = (n, desc) => ({
    id: uid('layer'),
    name: n,
    visible: true,
    locked: false,
    opacity: 1,
    blend: 'source-over',
    description: desc,
    nodes: [],
  })
  return {
    id,
    name,
    width: 1920,
    height: 1080,
    background: {
      type: 'linear',
      angle: 135,
      stops: [
        { offset: 0, color: '#050C1A' },
        { offset: 1, color: '#0A1830' },
      ],
    },
    gridSize: 8,
    showGrid: true,
    theme: {
      primary: COLORS.cyan,
      accent: COLORS.amber,
      text: '#E8F6FF',
      subText: '#7C9BB8',
      grid: 'rgba(51,225,237,0.22)',
    },
    layers: [layer('背景层', '底色与装饰'), layer('数据层', '组件与图表'), layer('交互层', '文本与按钮')],
  }
}

export function buildDemoDatasets() {
  const now = new Date().toISOString()
  return [
    {
      id: 'ds_traffic',
      name: '园区分时通行量',
      description: 'traffic_hourly 表:每小时的进站 / 出站人数与平均等待时长',
      type: 'sql',
      sql: 'SELECT hour, label, inbound, outbound, avg_wait FROM traffic_hourly ORDER BY hour',
    },
    {
      id: 'ds_region',
      name: '区域销售汇总',
      description: 'region_sales 表:各园区销售额、订单量与同比',
      type: 'sql',
      sql: 'SELECT region, amount, orders, growth FROM region_sales ORDER BY amount DESC',
    },
    {
      id: 'ds_device',
      name: '设备在线情况',
      description: 'device_status 表:按设备类别的纳管数与在线数',
      type: 'sql',
      sql: 'SELECT device, category, total, online, rate FROM device_status ORDER BY total DESC',
    },
    {
      id: 'ds_alert',
      name: '实时告警流',
      description: 'alert_stream 表:最近的告警事件',
      type: 'sql',
      sql: 'SELECT id, level, source, message, happened_at FROM alert_stream ORDER BY happened_at DESC LIMIT 40',
    },
    {
      id: 'ds_health',
      name: '服务健康度',
      description: 'service_health 表:服务评分、延迟、错误数与可用率',
      type: 'sql',
      sql: 'SELECT service, score, latency, errors, uptime FROM service_health',
    },
    {
      id: 'ds_sim_qps',
      name: '实时 QPS(模拟)',
      description: '内置随机游走生成器,无需建表即可演示「实时刷新」',
      type: 'sim',
      sim: {
        series: ['ingress', 'egress'],
        points: 24,
        min: 1200,
        max: 4200,
        drift: 0.10,
        phase: 0.4,
        timeAxis: true,
        stepSeconds: 300,
      },
    },
  ].map((d) => ({ ...d, createdAt: now, updatedAt: now }))
}
