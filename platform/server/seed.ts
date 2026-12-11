import type { State } from './model.js';
export function seed(demo: boolean): State {
  const now = new Date().toISOString();
  return {
    config: {
      name: '茶颜小馆',
      announcement: '今日现煮，一杯一杯认真做。',
      dailyCoins: 20,
      initialCoins: 200,
      maintenance: false,
    },
    users: demo
      ? [
          {
            id: 'demo-a',
            name: '体验顾客',
            avatar: '',
            balance: 520,
            lastClaim: '',
            lastSeen: now,
            createdAt: now,
          },
        ]
      : [],
    categories: [
      { id: 'classic', name: '招牌奶茶', subtitle: '每天现煮', sort: 1, active: true },
      { id: 'fruit', name: '鲜果茶', subtitle: '当季水果', sort: 2, active: true },
      { id: 'pure', name: '原叶纯茶', subtitle: '不加奶也好喝', sort: 3, active: true },
      { id: 'snack', name: '小食', subtitle: '配茶刚好', sort: 4, active: true },
    ],
    products: [
      ['milktea', 'classic', '茉香奶绿', '茉莉初雪打底', '茉莉绿茶配鲜奶，少糖更清爽。', 12, 'tea', '招牌'],
      ['pearl', 'classic', '珍珠奶茶', '黑糖珍珠现煮', '现煮黑糖珍珠，Q弹不粘牙。', 14, 'tea', '人气'],
      ['oolong', 'classic', '桂花乌龙拿铁', '桂花香、奶香', '乌龙茶底加桂花蜜，奶香收尾。', 16, 'tea', '新品'],
      [
        'mango',
        'fruit',
        '杨枝甘露',
        '芒果 + 西柚 + 椰奶',
        '当季芒果打底，西柚粒和椰奶分层。',
        18,
        'flower',
        '当季',
      ],
      [
        'lemon',
        'fruit',
        '鸭屎香柠檬茶',
        '手打柠檬，微涩回甘',
        '鸭屎香单丛配手打香水柠檬，冰饮最佳。',
        15,
        'flower',
        '解腻',
      ],
      [
        'passion',
        'fruit',
        '满杯百香果',
        '整颗果肉，酸得刚好',
        '百香果果肉加蜂蜜，酸度可按口味调。',
        16,
        'flower',
        '人气',
      ],
      ['jasmine', 'pure', '茉香绿茶', '冷泡 6 小时', '冷泡茉莉绿茶，清甜不涩。', 10, 'garden', '冷泡'],
      ['spring', 'pure', '四季春', '清香型乌龙', '四季春茶汤清亮，回甘明显。', 10, 'garden', '清爽'],
      ['peach', 'pure', '蜜桃乌龙', '果香与茶香', '蜜桃果干窨制乌龙，无糖也好喝。', 12, 'garden', '无糖'],
      ['taro', 'snack', '芋泥啵啵', '手打芋泥', '荔浦芋头手打，配小芋圆。', 14, 'bowl', '招牌'],
      ['chicken', 'snack', '鸡米花', '现炸一份', '现点现炸，撒椒盐。', 12, 'bowl', '热食'],
      ['fries', 'snack', '粗薯条', '外脆内绵', '粗切薯条，配番茄酱。', 10, 'bowl', '热食'],
    ].map((p, i) => ({
      id: String(p[0]),
      categoryId: String(p[1]),
      name: String(p[2]),
      subtitle: String(p[3]),
      description: String(p[4]),
      price: Number(p[5]),
      art: String(p[6]),
      tag: String(p[7]),
      stock: 99,
      limit: 5,
      sort: i + 1,
      active: true,
    })),
    orders: [],
    events: [],
    logs: [],
  };
}
