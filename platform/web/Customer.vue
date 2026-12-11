<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { api, date, status } from './api';
import Icon from './Icon.vue';
import type { Product, Category, State, User, Order, Event, Entry } from '../server/model';

type Profile = User & {
  orders: Order[];
  entries: (Entry & { author: string; mine: boolean })[];
  events: Event[];
  canClaim: boolean;
};

const tab = ref('menu'),
  category = ref('all'),
  search = ref(''),
  loading = ref(true),
  busy = ref(false),
  error = ref('');
const catalog = ref<{
  products: Product[];
  categories: Category[];
  config: State['config'];
  demo: boolean;
}>({
  products: [],
  categories: [],
  config: {
    name: '茶颜小馆',
    announcement: '今日现煮，一杯一杯认真做。',
    dailyCoins: 20,
    initialCoins: 200,
    maintenance: false,
  },
  demo: false,
});
const profile = ref<Profile | null>(null),
  uid = ref(localStorage.getItem('shop-user') || ''),
  cart = ref<Record<string, number>>({});
const checkout = ref(false),
  detail = ref<Product | null>(null),
  note = ref(''),
  requestId = ref(''),
  orderFilter = ref('all'),
  nickname = ref(''),
  wall = ref<'wish' | 'blessing' | 'vent'>('wish'),
  wallText = ref('');
const hits = ref<{ id: number; text: string; crit: boolean; x: number; y: number }[]>([]),
  combo = ref(0),
  damage = ref(0),
  hitting = ref(false),
  shake = ref(false);
let hitSeq = 0,
  lastHit = 0,
  bagTimer: ReturnType<typeof setTimeout> | undefined;

function punch() {
  const now = Date.now();
  combo.value = now - lastHit < 900 ? combo.value + 1 : 1;
  lastHit = now;
  const crit = Math.random() < 0.18;
  const base = 5 + Math.floor(Math.random() * 9);
  const dmg = crit ? base * 3 : base;
  hitSeq += 1;
  const id = hitSeq;
  hits.value.push({
    id,
    text: crit ? `-${dmg} 暴击!` : `-${dmg}`,
    crit,
    x: 30 + Math.random() * 170,
    y: 70 + Math.random() * 140,
  });
  damage.value += dmg;
  hitting.value = true;
  shake.value = crit;
  if (bagTimer) clearTimeout(bagTimer);
  bagTimer = setTimeout(() => {
    hitting.value = false;
    shake.value = false;
  }, 320);
  setTimeout(() => {
    hits.value = hits.value.filter((h) => h.id !== id);
  }, 900);
}

const nav = [
  { id: 'menu', name: '点单', icon: 'leaf' },
  { id: 'wall', name: '留言墙', icon: 'flower' },
  { id: 'orders', name: '订单', icon: 'order' },
  { id: 'me', name: '我的', icon: 'user' },
];

const products = computed(() =>
  catalog.value.products.filter(
    (p) =>
      (category.value === 'all' || p.categoryId === category.value) &&
      (!search.value || `${p.name}${p.subtitle}`.includes(search.value)),
  ),
);
const quantity = computed(() =>
  Object.values(cart.value).reduce((n, v) => n + (v || 0), 0),
);
const total = computed(() =>
  Object.entries(cart.value).reduce((n, [id, v]) => {
    const p = catalog.value.products.find((x) => x.id === id);
    return n + (p ? p.price * v : 0);
  }, 0),
);
const lines = computed(() =>
  Object.entries(cart.value)
    .map(([id, v]) => ({ product: catalog.value.products.find((p) => p.id === id), quantity: v }))
    .filter((l): l is { product: Product; quantity: number } => !!l.product),
);
const entries = computed(() =>
  (profile.value?.entries || []).filter((e) => e.kind === wall.value),
);
const orders = computed(
  () => profile.value?.orders.filter((o) => orderFilter.value === 'all' || o.status === orderFilter.value) || [],
);

function loadCart() {
  cart.value = JSON.parse(localStorage.getItem(`shop-cart-${uid.value}`) || '{}');
}
function persistCart() {
  localStorage.setItem(`shop-cart-${uid.value}`, JSON.stringify(cart.value));
}
async function load() {
  loading.value = true;
  error.value = '';
  try {
    catalog.value = await api('catalog');
    if (uid.value) {
      try {
        profile.value = await api(`profile?userId=${encodeURIComponent(uid.value)}`);
        nickname.value = profile.value?.name || '';
      } catch {
        uid.value = '';
        localStorage.removeItem('shop-user');
        profile.value = null;
      }
    }
    loadCart();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    loading.value = false;
  }
}
async function act(fn: () => Promise<unknown>, message?: string) {
  if (busy.value) return;
  busy.value = true;
  try {
    await fn();
    if (message) ElMessage.success(message);
    await load();
  } catch (e) {
    ElMessage.error((e as Error).message);
  } finally {
    busy.value = false;
  }
}
async function login(persona = 'demo-a') {
  await act(async () => {
    const u = await api('login', 'POST', { mode: 'demo', persona });
    uid.value = u.id;
    localStorage.setItem('shop-user', u.id);
    loadCart();
  }, '欢迎光临');
}
function add(p: Product, delta = 1) {
  if (!profile.value) {
    ElMessage.info('请先登录');
    tab.value = 'me';
    return;
  }
  const n = (cart.value[p.id] || 0) + delta;
  if (n > Math.min(p.stock, p.limit)) {
    ElMessage.warning('已到余量或每日限购数量');
    return;
  }
  if (n <= 0) delete cart.value[p.id];
  else cart.value[p.id] = n;
  persistCart();
}
function openCheckout() {
  if (!quantity.value) return;
  if (!profile.value) {
    tab.value = 'me';
    ElMessage.info('请先登录');
    return;
  }
  if (!requestId.value) requestId.value = crypto.randomUUID();
  note.value = '';
  checkout.value = true;
}
async function submit() {
  await act(async () => {
    await api(`orders/${uid.value}`, 'POST', {
      requestId: requestId.value,
      note: note.value,
      items: lines.value.map((l) => ({ productId: l.product.id, quantity: l.quantity })),
    });
    cart.value = {};
    persistCart();
    requestId.value = '';
    checkout.value = false;
    tab.value = 'orders';
  }, '下单成功，门店接单后会更新状态');
}
async function cancel(o: Order) {
  try {
    await ElMessageBox.confirm('取消后积分和库存会原数退回。', '取消这个订单？', {
      confirmButtonText: '取消订单',
      cancelButtonText: '再想想',
      type: 'warning',
    });
  } catch {
    return;
  }
  await act(() => api(`orders/${uid.value}/${o.id}`, 'POST', { action: 'cancel' }), '订单已取消');
}
async function sendEntry() {
  if (!wallText.value.trim()) return;
  await act(async () => {
    await api(`entries/${uid.value}`, 'POST', { kind: wall.value, text: wallText.value });
    wallText.value = '';
  }, wall.value === 'vent' ? '先放在这里' : '便笺已留在墙上');
}
async function entryAction(e: Entry, action: string) {
  if (action === 'delete') {
    try {
      await ElMessageBox.confirm('删除后不可恢复。', '删除这张便笺？', {
        confirmButtonText: '删除',
        cancelButtonText: '返回',
        type: 'warning',
      });
    } catch {
      return;
    }
  }
  await act(() => api(`entries/${uid.value}/${e.id}`, 'POST', { action }));
}
async function saveNickname() {
  if (!nickname.value.trim()) return;
  await act(
    () => api(`profile/${uid.value}`, 'POST', { name: nickname.value.trim() }),
    '昵称已保存',
  );
}
function initials(name: string) {
  return (name || '茶').slice(0, 1);
}

let onVisible = () => {
  if (document.visibilityState === 'visible') load();
};
onMounted(() => {
  load();
  document.addEventListener('visibilitychange', onVisible);
});
onUnmounted(() => document.removeEventListener('visibilitychange', onVisible));
</script>

<template>
  <div class="customer-shell">
    <header class="masthead">
      <a class="brand" href="/couple/">
        <span class="brand-mark">茶<i>馆</i></span>
        <span>{{ catalog.config.name }}<small>{{ catalog.config.announcement }}</small></span>
      </a>
      <button class="account-button" @click="tab = 'me'">
        {{ profile ? profile.name : '登录' }}
      </button>
    </header>

    <div v-if="error" class="error-banner" @click="load">{{ error }}　点击重试</div>
    <div v-if="catalog.config.maintenance" class="error-banner">门店休息中，暂时不能下单。</div>

    <main v-if="tab === 'menu'" class="menu-page">
      <section class="hero">
        <div class="hero-copy" style="flex-direction: column; gap: 12px">
          <h1>今日现煮，<br />一杯一杯认真做。</h1>
          <p>招牌奶茶 · 鲜果茶 · 原叶纯茶 · 小食。点单后门店接单，做好通知你取。</p>
        </div>
        <img class="hero-art" :src="'/couple/art/tea.svg'" alt="" />
        <span class="hero-seal">现点<br />现做</span>
      </section>

      <div class="welcome-strip">
        <span>{{ catalog.config.announcement }}</span>
        <span>积分 <strong>{{ profile ? profile.balance : '—' }}</strong></span>
      </div>

      <section class="section-title">
        <div>
          <h2>今日茶单</h2>
          <p>现点现做，每日限量供应。</p>
        </div>
        <input v-model="search" class="search" placeholder="搜索饮品" aria-label="搜索饮品" />
      </section>

      <div class="menu-layout">
        <nav class="category-list">
          <button :class="{ active: category === 'all' }" @click="category = 'all'">
            全部<small>今日供应</small>
          </button>
          <button
            v-for="c in catalog.categories"
            :key="c.id"
            :class="{ active: category === c.id }"
            @click="category = c.id"
          >
            {{ c.name }}<small>{{ c.subtitle }}</small>
          </button>
        </nav>

        <div class="product-grid">
          <article v-for="p in products" :key="p.id" class="product">
            <button class="product-picture" @click="detail = p">
              <img :src="`/couple/art/${p.art}.svg`" :alt="p.name" />
              <span class="product-tag">{{ p.tag }}</span>
            </button>
            <div class="product-copy">
              <h3 class="product-name" @click="detail = p">{{ p.name }}</h3>
              <p>{{ p.subtitle }}</p>
              <small class="stock">每日限 {{ p.limit }} 份 · 余 {{ p.stock }} 份</small>
              <div class="product-bottom">
                <span class="price"><Icon name="heart" />{{ p.price }}<small>积分</small></span>
                <span class="stepper">
                  <button v-if="cart[p.id]" @click="add(p, -1)" aria-label="减少">−</button>
                  <b v-if="cart[p.id]">{{ cart[p.id] }}</b>
                  <button class="add" :disabled="!p.stock || catalog.config.maintenance" @click="add(p, 1)" aria-label="添加">
                    +
                  </button>
                </span>
              </div>
            </div>
          </article>
          <div v-if="!products.length && !loading" class="empty">
            <h3>这个分类还没有商品</h3>
            <p>换个分类或关键词看看。</p>
          </div>
        </div>
      </div>

      <p class="customer-footer">
        {{ catalog.config.name }} · 积分仅用于本店点单<br />
        不充值、不提现，不涉及真实支付。
      </p>
    </main>

    <main v-else-if="tab === 'wall'" class="inner-page">
      <div class="page-heading">
        <div>
          <h1>留言墙</h1>
          <p>许愿、祈福，或者把烦恼放这里。</p>
        </div>
      </div>
      <div class="tabs">
        <button :class="{ active: wall === 'wish' }" @click="wall = 'wish'">许愿墙</button>
        <button :class="{ active: wall === 'blessing' }" @click="wall = 'blessing'">祈福墙</button>
        <button :class="{ active: wall === 'vent' }" @click="wall = 'vent'">出气筒</button>
      </div>
      <section class="wall-intro">
        <h2>{{ wall === 'wish' ? '把愿望，写给明天' : wall === 'blessing' ? '平安喜乐，都送给你' : '不开心，先放在这里' }}</h2>
        <p>
          {{
            wall === 'vent'
              ? '只对自己可见。把气放在这里，不带给别人。'
              : wall === 'wish'
                ? '写下想实现的小事，实现了就打个勾。'
                : '给路过的人一句祝福。'
          }}
        </p>
        <img :src="`/couple/art/${wall === 'vent' ? 'hug' : 'flower'}.svg`" alt="" />
      </section>
      <div v-if="wall === 'vent'" class="bag-stage" :class="{ shake }">
        <div class="bag-stats"><span>连击 {{ combo }}</span><span>累计伤害 {{ damage }}</span></div>
        <div class="bag-hit-area" @click="punch">
          <div class="bag" :class="{ hitting }">
            <span class="bag-rope"></span><span class="bag-ring"></span>
            <div class="bag-body">沙包</div>
          </div>
        </div>
        <span v-for="h in hits" :key="h.id" class="hit-text" :class="{ crit: h.crit }" :style="{ left: h.x + 'px', top: h.y + 'px' }">
          {{ h.text }}
        </span>
        <div class="bag-tip">点沙包出气 · 每下随机伤害，有小概率暴击</div>
      </div>
      <div v-if="!profile" class="login-panel">
        <h2>登录后就能留言</h2>
        <p>微信小程序内登录后可发布便笺。</p>
        <button v-if="catalog.demo" class="primary" @click="login()">体验登录</button>
      </div>
      <template v-else>
        <form class="wall-form" @submit.prevent="sendEntry">
          <label for="wall-note">写一张便笺</label>
          <textarea
            id="wall-note"
            v-model="wallText"
            maxlength="300"
            :placeholder="
              wall === 'vent' ? '写下此刻想说的话…' : wall === 'wish' ? '想实现的一件小事…' : '想送出的祝福…'
            "
          />
          <div class="actions">
            <small>{{ wallText.length }} / 300</small>
            <button class="primary" :disabled="busy || !wallText.trim()">留在墙上</button>
          </div>
        </form>
        <div class="wall-grid">
          <article v-for="e in entries" :key="e.id" class="note">
            <header>
              <span>{{ e.mine ? '我' : e.author }} · {{ date(e.createdAt) }}</span>
            </header>
            <p>{{ e.text }}</p>
            <div class="actions">
              <button v-if="wall !== 'vent'" :disabled="busy || e.reactions.includes(uid)" @click="entryAction(e, 'heart')">
                ♡ {{ e.reactions.length }} 份回应
              </button>
              <button v-if="wall === 'wish' && e.mine" :disabled="busy || e.resolved" @click="entryAction(e, 'resolve')">
                {{ e.resolved ? '已实现' : '标记实现' }}
              </button>
              <button v-if="e.mine" :disabled="busy" @click="entryAction(e, 'delete')">删除</button>
            </div>
          </article>
          <div v-if="!entries.length" class="empty">
            <h3>墙上还留着一个位置</h3>
            <p>第一张便笺，就从今天开始。</p>
          </div>
        </div>
      </template>
    </main>
    <main v-else-if="tab === 'orders'" class="inner-page">
      <div class="page-heading">
        <div>
          <h1>我的订单</h1>
          <p>下单后门店接单，做好会更新状态。</p>
        </div>
      </div>
      <div class="tabs">
        <button :class="{ active: orderFilter === 'all' }" @click="orderFilter = 'all'">全部</button>
        <button :class="{ active: orderFilter === 'pending' }" @click="orderFilter = 'pending'">待接单</button>
        <button :class="{ active: orderFilter === 'accepted' }" @click="orderFilter = 'accepted'">制作中</button>
        <button :class="{ active: orderFilter === 'completed' }" @click="orderFilter = 'completed'">已完成</button>
        <button :class="{ active: orderFilter === 'cancelled' }" @click="orderFilter = 'cancelled'">已取消</button>
      </div>

      <article v-for="o in orders" :key="o.id" class="order-card">
        <header>
          <span class="status">{{ status[o.status] }}</span>
          <span class="order-id">#{{ o.id.slice(0, 8) }}</span>
        </header>
        <p class="muted">{{ date(o.createdAt) }}</p>
        <div v-for="line in o.items" :key="line.productId" class="order-line">
          <span>{{ line.name }} × {{ line.quantity }}</span>
          <span>{{ line.price * line.quantity }} 积分</span>
        </div>
        <p v-if="o.note" class="order-note">备注：{{ o.note }}</p>
        <div class="order-total">合计 {{ o.total }} 积分</div>
        <div class="actions">
          <button v-if="['pending', 'accepted'].includes(o.status)" class="outline" :disabled="busy" @click="cancel(o)">
            取消订单
          </button>
        </div>
      </article>

      <div v-if="!orders.length" class="empty">
        <h3>还没有订单</h3>
        <p>挑一杯今天的茶吧。</p>
        <button class="primary" @click="tab = 'menu'">去点单</button>
      </div>
    </main>

    <main v-else class="inner-page">
      <div class="page-heading">
        <div>
          <h1>我的</h1>
          <p>积分、订单和资料都在这里。</p>
        </div>
        <a href="/couple/admin/" class="text-link">门店后台 <Icon name="arrow" /></a>
      </div>

      <div v-if="wall === 'vent'" class="bag-stage" :class="{ shake }">
        <div class="bag-stats"><span>连击 {{ combo }}</span><span>累计伤害 {{ damage }}</span></div>
        <div class="bag-hit-area" @click="punch">
          <div class="bag" :class="{ hitting }">
            <span class="bag-rope"></span><span class="bag-ring"></span>
            <div class="bag-body">沙包</div>
          </div>
        </div>
        <span v-for="h in hits" :key="h.id" class="hit-text" :class="{ crit: h.crit }" :style="{ left: h.x + 'px', top: h.y + 'px' }">
          {{ h.text }}
        </span>
        <div class="bag-tip">点沙包出气 · 每下随机伤害，有小概率暴击</div>
      </div>
      <div v-if="!profile" class="login-panel">
        <img :src="'/couple/art/tea.svg'" alt="一杯茶" />
        <h2>欢迎光临</h2>
        <p>
          {{
            catalog.demo
              ? '浏览器体验使用示例账号；正式使用请在微信小程序内登录。'
              : '请在微信小程序中登录后点单。'
          }}
        </p>
        <button v-if="catalog.demo" class="primary" :disabled="busy" @click="login()">体验登录</button>
      </div>

      <template v-else>
        <section class="profile-strip">
          <div class="couple-people">
            <span class="avatar large">{{ initials(profile.name) }}</span>
            <div>
              <h2>{{ profile.name }}</h2>
              <p>欢迎回来，今天喝点什么？</p>
            </div>
          </div>
          <div class="balance">
            <span>我的积分</span><strong>{{ profile.balance }}</strong
            ><button
              class="outline"
              :disabled="busy || !profile.canClaim"
              @click="act(() => api(`claim/${uid}`, 'POST'), '签到成功')"
            >
              {{ profile.canClaim ? `签到 +${catalog.config.dailyCoins}` : '今日已签到' }}
            </button>
          </div>
        </section>

        <div class="profile-links">
          <button @click="tab = 'orders'">我的订单<small>{{ profile.orders.length }} 单 ›</small></button>
          <button @click="tab = 'menu'">继续点单<small>今日茶单 ›</small></button>
        </div>

        <section class="profile-settings">
          <h2>资料</h2>
          <label for="nickname">昵称</label>
          <div class="cell">
            <input id="nickname" v-model="nickname" maxlength="20" />
            <button class="outline" :disabled="busy || !nickname.trim()" @click="saveNickname">保存</button>
          </div>
          <p class="muted">头像是微信授权头像，在小程序内点击头像即可更新。</p>
        </section>

        <section class="profile-settings">
          <h2>积分说明</h2>
          <p class="muted">积分用于本店点单，不做充值、不能提现。每日签到可领取，取消订单原数退回。</p>
        </section>

        <section class="timeline">
          <h2>最近记录</h2>
          <div v-for="e in profile.events" :key="e.id" class="cell">
            <span class="muted">{{ date(e.createdAt) }}</span>
            <span>{{ e.text }}</span>
            <span v-if="e.delta !== undefined">{{ e.delta > 0 ? '+' : '' }}{{ e.delta }} 积分</span>
          </div>
          <p v-if="!profile.events.length" class="muted">还没有记录，先点一杯吧。</p>
        </section>
      </template>
    </main>

    <div v-if="tab === 'menu'" class="cart-dock">
      <div class="cart-summary">
        <strong>{{ quantity ? `已选 ${quantity} 件` : '还没选饮品' }}</strong>
        <small>积分支付</small>
      </div>
      <span class="cart-total">{{ total }}<small>积分</small></span>
      <button class="primary" :disabled="!quantity || catalog.config.maintenance" @click="openCheckout">
        去结算 ›
      </button>
    </div>

    <nav class="mobile-nav">
      <button v-for="n in nav" :key="n.id" :class="{ selected: tab === n.id }" @click="tab = n.id">
        <Icon :name="n.icon" /><span>{{ n.name }}</span>
      </button>
    </nav>

    <el-dialog :model-value="!!detail" title="商品详情" width="420px" @close="detail = null">
      <template v-if="detail">
        <img class="detail-art" :src="`/couple/art/${detail.art}.svg`" :alt="detail.name" />
        <h2>{{ detail.name }}</h2>
        <p>{{ detail.description }}</p>
        <p class="muted">{{ detail.price }} 积分 · 每日限 {{ detail.limit }} 份</p>
        <button class="primary" :disabled="!detail.stock" @click="add(detail, 1); detail = null">
          加入订单
        </button>
      </template>
    </el-dialog>

    <el-dialog :model-value="checkout" title="确认订单" width="460px" @close="checkout = false">
      <div v-for="l in lines" :key="l.product.id" class="checkout-line">
        <span>{{ l.product.name }} × {{ l.quantity }}</span>
        <span>{{ l.product.price * l.quantity }} 积分</span>
      </div>
      <label for="note">备注</label>
      <textarea id="note" v-model="note" maxlength="200" placeholder="比如：少冰、不要糖。" />
      <div class="checkout-total">
        <span>可用 {{ profile?.balance }} 积分</span>
        <strong>共 {{ total }} 积分</strong>
      </div>
      <p class="muted">下单后门店接单制作。取消未完成订单，积分原数退回。</p>
      <button class="primary" :disabled="busy || total > (profile?.balance || 0)" @click="submit">
        {{ total > (profile?.balance || 0) ? '积分不足' : '确认下单' }}
      </button>
    </el-dialog>
  </div>
</template>
