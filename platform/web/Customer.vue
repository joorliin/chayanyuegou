<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { api, date, status } from './api';
import Icon from './Icon.vue';
import type { Product, Category, State, User, Coupon, Order, Entry, Event } from '../server/model';
type Profile = User & {
  partner: User | null;
  coupons: Coupon[];
  orders: Order[];
  entries: Entry[];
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
    name: '茶颜悦狗',
    announcement: '把偏爱，点进日常。',
    dailyCoins: 20,
    initialCoins: 200,
    maintenance: false,
  },
  demo: false,
});
const profile = ref<Profile | null>(null),
  uid = ref(localStorage.getItem('tea-user') || ''),
  cart = ref<Record<string, number>>({});
const checkout = ref(false),
  detail = ref<Product | null>(null),
  note = ref(''),
  requestId = ref(''),
  wall = ref<'wish' | 'blessing' | 'vent'>('wish'),
  wallText = ref(''),
  ventCount = ref(0),
  orderFilter = ref('all'),
  couponFilter = ref('available');
const invite = ref(''),
  nickname = ref('');
const nav = [
  { id: 'menu', name: '点一份偏爱', icon: 'leaf' },
  { id: 'together', name: '两个人的事', icon: 'flower' },
  { id: 'orders', name: '心意订单', icon: 'order' },
  { id: 'me', name: '我的小馆', icon: 'user' },
];
const products = computed(() =>
  catalog.value.products.filter(
    (p) =>
      (category.value === 'all' || p.categoryId === category.value) &&
      (!search.value || `${p.name}${p.subtitle}`.includes(search.value)),
  ),
);
const lines = computed(() =>
  Object.entries(cart.value)
    .map(([id, quantity]) => ({
      product: catalog.value.products.find((p) => p.id === id),
      quantity,
    }))
    .filter((l): l is { product: Product; quantity: number } => !!l.product),
);
const total = computed(() => lines.value.reduce((n, l) => n + l.product.price * l.quantity, 0)),
  quantity = computed(() => lines.value.reduce((n, l) => n + l.quantity, 0));
const orders = computed(
  () =>
    profile.value?.orders.filter(
      (o) => orderFilter.value === 'all' || o.status === orderFilter.value,
    ) || [],
);
const coupons = computed(
  () => profile.value?.coupons.filter((c) => c.status === couponFilter.value) || [],
);
const entries = computed(() => profile.value?.entries.filter((e) => e.kind === wall.value) || []);
const wallCopy = {
  wish: {
    title: '把愿望，写给明天',
    desc: '大到一起旅行，小到晚饭吃什么。',
    placeholder: '下次，我们一起……',
  },
  blessing: {
    title: '平安喜乐，都送给你',
    desc: '把一句祝福，留在我们的小馆。',
    placeholder: '愿你今天……',
  },
  vent: {
    title: '不开心，先放在这里',
    desc: '只对自己可见。小狗接住情绪，不把气撒给彼此。',
    placeholder: '今天让我有点不开心的是……',
  },
};
function scrollMenu() {
  document.getElementById('menu-list')?.scrollIntoView({ behavior: 'smooth' });
}
function persistCart() {
  localStorage.setItem(`tea-cart-${uid.value}`, JSON.stringify(cart.value));
  requestId.value = '';
  localStorage.removeItem(`tea-order-${uid.value}`);
}
function restoreCart() {
  try {
    cart.value = JSON.parse(localStorage.getItem(`tea-cart-${uid.value}`) || '{}');
    const p = JSON.parse(localStorage.getItem(`tea-order-${uid.value}`) || 'null');
    if (p) {
      cart.value = p.cart;
      note.value = p.note;
      requestId.value = p.requestId;
    }
  } catch {
    cart.value = {};
  }
}
async function load() {
  loading.value = true;
  error.value = '';
  try {
    catalog.value = await api('catalog');
    if (uid.value) {
      try {
        profile.value = await api(`profile?userId=${encodeURIComponent(uid.value)}`);
        nickname.value = profile.value!.name;
      } catch (e) {
        error.value = (e as Error).message;
      }
    }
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
    localStorage.setItem('tea-user', u.id);
    restoreCart();
  }, '欢迎回到小馆');
}
function add(p: Product, delta = 1) {
  if (!profile.value) {
    ElMessage.info('先进入小馆，再为另一半点单吧');
    tab.value = 'me';
    return;
  }
  const n = (cart.value[p.id] || 0) + delta;
  if (n > Math.min(p.stock, p.limit)) {
    ElMessage.warning('已到余量或每日限点数量');
    return;
  }
  if (n <= 0) delete cart.value[p.id];
  else cart.value[p.id] = n;
  persistCart();
}
function openCheckout() {
  if (!quantity.value) return;
  if (!profile.value?.partner) {
    tab.value = 'me';
    ElMessage.info('先绑定另一半，再送出心意');
    return;
  }
  checkout.value = true;
}
async function submit() {
  await act(async () => {
    if (!requestId.value) requestId.value = crypto.randomUUID();
    localStorage.setItem(
      `tea-order-${uid.value}`,
      JSON.stringify({ requestId: requestId.value, cart: cart.value, note: note.value }),
    );
    await api(`orders/${uid.value}`, 'POST', {
      requestId: requestId.value,
      note: note.value,
      items: lines.value.map((l) => ({ productId: l.product.id, quantity: l.quantity })),
    });
    cart.value = {};
    persistCart();
    note.value = '';
    checkout.value = false;
    tab.value = 'orders';
  }, '心意已送出，等另一半回应');
}
async function orderAction(o: Order, action: string) {
  if (action === 'cancel') {
    try {
      await ElMessageBox.confirm('取消后，爱心币和项目余量会原数退回。', '取消这份心意？', {
        confirmButtonText: '确认取消',
        cancelButtonText: '再想想',
      });
    } catch {
      return;
    }
  }
  await act(() => api(`orders/${uid.value}/${o.id}`, 'POST', { action }), '心意状态已更新');
}
async function redeem(c: Coupon) {
  try {
    await ElMessageBox.confirm(
      '请和另一半约好时间。确认后，这张券会标记为已使用。',
      '使用「' + c.name + '」？',
      { confirmButtonText: '约好啦，使用', cancelButtonText: '再等等' },
    );
  } catch {
    return;
  }
  await act(() => api(`coupons/${uid.value}/${c.id}`, 'POST'), '又完成一件两个人的小事');
}
async function sendEntry() {
  if (!wallText.value.trim()) return;
  await act(
    async () => {
      await api(`entries/${uid.value}`, 'POST', { kind: wall.value, text: wallText.value });
      wallText.value = '';
    },
    wall.value === 'vent' ? '烦恼已放下，小狗陪着你' : '便笺已留在墙上',
  );
}
async function entryAction(e: Entry, action: string) {
  await act(() => api(`entries/${uid.value}/${e.id}`, 'POST', { action }));
}
function changeNote() {
  requestId.value = '';
  localStorage.removeItem(`tea-order-${uid.value}`);
}
function online() {
  load();
}
onMounted(() => {
  restoreCart();
  load();
  window.addEventListener('online', online);
});
onUnmounted(() => window.removeEventListener('online', online));
</script>

<template>
  <div class="customer">
    <header class="masthead">
      <a class="brand" href="/couple/" aria-label="茶颜悦狗首页"
        ><span class="brand-mark">茶<small>犬</small></span
        ><span>{{ catalog.config.name }}<small>两人小馆 · 心意常开</small></span></a
      >
      <nav class="desktop-nav" aria-label="主导航">
        <button
          v-for="n in nav"
          :key="n.id"
          :class="{ selected: tab === n.id }"
          @click="tab = n.id"
        >
          <Icon :name="n.icon" />{{ n.name }}
        </button>
      </nav>
      <button class="account-button" @click="tab = 'me'">
        <span class="avatar">{{ profile?.name.slice(0, 1) || '客' }}</span
        ><span>{{ profile?.name || '入座小馆' }}</span>
      </button>
    </header>
    <div v-if="error" class="error-banner" role="alert">
      {{ error }} <button @click="load">重新连接</button>
    </div>
    <div v-if="catalog.config.maintenance" class="notice">
      小馆休息中，暂时不能点单。已有心意仍可查看。
    </div>
    <main v-if="tab === 'menu'" class="menu-page">
      <section class="hero">
        <div class="hero-copy">
          <span class="vertical-note">人间小事 · 两人份</span>
          <div>
            <h1>茶颜悦狗<span>把偏爱，点进日常。</span></h1>
            <p>不卖奶茶，只供应两个人的小欢喜。<br />一份拥抱，一场散步，一点刚刚好的喜欢。</p>
            <button class="text-link" @click="scrollMenu">
              翻开今日菜单 <Icon name="arrow" />
            </button>
          </div>
        </div>
        <img
          class="hero-art"
          :src="'/couple/art/garden.svg'"
          alt="原创插画：两只小狗坐在茶馆窗前，共享一壶茶"
        />
        <div class="hero-seal">偏爱<br />专供</div>
      </section>
      <div class="welcome-strip">
        <div>
          <Icon name="leaf" /><span>{{ catalog.config.announcement }}</span>
        </div>
        <button @click="tab = 'me'">
          <Icon name="heart" />我的爱心币 <strong>{{ profile?.balance ?? '—' }}</strong><Icon
            name="arrow"
          />
        </button>
      </div>
      <section id="menu-list" class="menu-section">
        <div class="section-title">
          <div>
            <h2>今日心意菜单</h2>
            <p>心意不限温度，喜欢没有标准糖度。</p>
          </div>
          <label class="search"
            ><Icon name="search" /><input
              v-model="search"
              placeholder="找一份心动"
              aria-label="搜索互动项目"
          /></label>
        </div>
        <div class="menu-layout">
          <aside class="category-list" aria-label="菜单分类">
            <button :class="{ active: category === 'all' }" @click="category = 'all'">
              全部心意<small>今日菜单</small></button
            ><button
              v-for="c in catalog.categories"
              :key="c.id"
              :class="{ active: category === c.id }"
              @click="category = c.id"
            >
              {{ c.name }}<small>{{ c.subtitle.slice(0, 7) }}</small>
            </button>
            <div class="category-bottom">
              <Icon name="leaf" /><span>一屋，两人<br />三餐，四季</span>
            </div>
          </aside>
          <div class="product-grid" v-loading="loading" element-loading-text="小馆正在备好菜单…">
            <article v-for="p in products" :key="p.id" class="product">
              <button class="product-picture" :aria-label="'查看' + p.name" @click="detail = p">
                <img :src="`/couple/art/${p.art}.svg`" :alt="p.name + '原创小狗插画'" /><span
                  v-if="p.tag"
                  class="product-tag"
                  >{{ p.tag }}</span
                >
              </button>
              <div class="product-copy">
                <button class="product-name" @click="detail = p">{{ p.name }}</button>
                <p>{{ p.subtitle }}</p>
                <small>每日限 {{ p.limit }} 份 · 余 {{ p.stock }} 份</small>
                <div class="product-bottom">
                  <span class="price"
                    ><Icon name="heart" /><strong>{{ p.price }}</strong
                    ><small>爱心币</small></span
                  >
                  <div class="stepper">
                    <button v-if="cart[p.id]" :aria-label="'减少' + p.name" @click="add(p, -1)">
                      −</button
                    ><span v-if="cart[p.id]">{{ cart[p.id] }}</span
                    ><button
                      class="add"
                      :disabled="!p.stock || catalog.config.maintenance"
                      :aria-label="'添加' + p.name"
                      @click="add(p)"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            </article>
            <div v-if="!loading && !products.length" class="empty">
              <h3>这份心意还没上菜单</h3>
              <p>换个关键词或看看其他分类吧。</p>
              <button
                class="outline"
                @click="
                  search = '';
                  category = 'all';
                "
              >
                查看全部心意
              </button>
            </div>
          </div>
        </div>
      </section>
      <section class="little-things">
        <div>
          <h2>菜单之外，也有心意</h2>
          <p>有话慢慢说，有愿一起许。</p>
        </div>
        <button
          @click="
            tab = 'together';
            wall = 'wish';
          "
        >
          <span>许愿墙</span><small>把「下次一起」记下来</small><Icon name="arrow" /></button
        ><button
          @click="
            tab = 'together';
            wall = 'vent';
          "
        >
          <span>小狗出气筒</span><small>先接住情绪，再好好说话</small><Icon name="arrow" />
        </button>
      </section>
      <footer class="customer-footer">
        茶颜悦狗 · 所有心意，仅供两人娱乐互动<small
          >爱心币不充值、不提现，不涉及真实商品或资金交易。</small
        >
      </footer>
    </main>

    <main v-else-if="tab === 'together'" class="inner-page">
      <div class="page-heading">
        <div>
          <h1>两个人的事</h1>
          <p>认真收藏每一句「我们」。</p>
        </div>
        <Icon name="flower" />
      </div>
      <div class="tabs">
        <button
          v-for="(v, k) in { wish: '许愿墙', blessing: '祈福墙', vent: '小狗出气筒' }"
          :key="k"
          :class="{ active: wall === k }"
          @click="
            wall = k;
            wallText = '';
          "
        >
          {{ v }}
        </button>
      </div>
      <section class="wall-intro">
        <div>
          <h2>{{ wallCopy[wall].title }}</h2>
          <p>{{ wallCopy[wall].desc }}</p>
          <template v-if="wall === 'vent'"
            ><button class="outline" @click="ventCount++">
              轻拍小狗，放下烦恼 · {{ ventCount }}
            </button>
            <p v-if="ventCount">
              {{
                ventCount < 5 ? '慢慢呼吸，你已经做得很好了。' : '好啦，喝口水，给自己一点时间。'
              }}
            </p></template
          >
        </div>
        <img
          :src="`/couple/art/${wall === 'vent' ? 'hug' : wall === 'wish' ? 'moon' : 'flower'}.svg`"
          alt="小狗陪你的小插画"
        />
      </section>
      <div v-if="!profile" class="empty">
        <h3>这些话，只说给我们听</h3>
        <button class="primary" @click="tab = 'me'">进入小馆</button>
      </div>
      <template v-else
        ><form class="wall-form" @submit.prevent="sendEntry">
          <label for="wall-note"
            >写一张{{ wall === 'vent' ? '私密烦恼' : wall === 'wish' ? '愿望' : '祝福' }}便笺</label
          ><textarea
            id="wall-note"
            v-model="wallText"
            :placeholder="wallCopy[wall].placeholder"
            maxlength="300"
          />
          <div>
            <small>{{ wallText.length }} / 300</small
            ><button class="primary" :disabled="busy || !wallText.trim() || !profile.partner">
              {{ profile.partner ? '留在小馆' : '请先绑定另一半' }}
            </button>
          </div>
        </form>
        <div class="wall-grid">
          <article v-for="e in entries" :key="e.id" class="note">
            <span
              >{{ e.userId === uid ? '我' : profile.partner?.name }} · {{ date(e.createdAt) }}</span
            >
            <p>{{ e.text }}</p>
            <div>
              <button
                v-if="wall !== 'vent'"
                @click="entryAction(e, 'heart')"
                :disabled="busy || e.reactions.includes(uid)"
              >
                <Icon name="heart" />{{ e.reactions.length }} 份回应</button
              ><button
                v-if="wall === 'wish'"
                :disabled="busy || e.resolved"
                @click="entryAction(e, 'resolve')"
              >
                {{ e.resolved ? '已一起实现' : '标记实现' }}</button
              ><button v-if="e.userId === uid" :disabled="busy" @click="entryAction(e, 'delete')">
                {{ wall === 'vent' ? '让烦恼散去' : '删除' }}
              </button>
            </div>
          </article>
          <div v-if="!entries.length" class="empty">
            <h3>墙上还留着一个位置</h3>
            <p>第一张便笺，就从今天开始。</p>
          </div>
        </div></template
      >
    </main>

    <main v-else-if="tab === 'orders'" class="inner-page">
      <div class="page-heading">
        <div>
          <h1>心意订单</h1>
          <p>送出的每一份喜欢，都有回音。</p>
        </div>
        <button class="outline" @click="load" :disabled="loading">刷新</button>
      </div>
      <div class="tabs">
        <button
          v-for="(v, k) in {
            all: '全部',
            pending: '等待回应',
            accepted: '已接下',
            completed: '已入券包',
            cancelled: '已取消',
          }"
          :key="k"
          :class="{ active: orderFilter === k }"
          @click="orderFilter = k"
        >
          {{ v }}
        </button>
      </div>
      <div v-if="!orders.length" class="empty">
        <img :src="'/couple/art/letter.svg'" alt="还没有送出的信" />
        <h3>第一份心意，等你落笔</h3>
        <p>去菜单挑一份喜欢，送给你的另一半。</p>
        <button class="primary" @click="tab = 'menu'">去点一份偏爱</button>
      </div>
      <article v-for="o in orders" :key="o.id" class="order-card">
        <header>
          <div>
            <span class="status" :class="o.status">{{ status[o.status] }}</span
            ><small
              >{{ o.userId === uid ? '我送出的心意' : '另一半送来的心意' }} ·
              {{ date(o.createdAt) }}</small
            >
          </div>
          <span class="order-id">{{ o.id.slice(0, 8) }}</span>
        </header>
        <div v-for="i in o.items" :key="i.productId" class="order-line">
          <span
            >{{ i.name }} <small>× {{ i.quantity }}</small></span
          ><strong>{{ i.price * i.quantity }} 爱心币</strong>
        </div>
        <p v-if="o.note" class="order-note">悄悄话：{{ o.note }}</p>
        <footer>
          <strong>合计 {{ o.total }} 爱心币</strong>
          <div class="actions">
            <button
              v-if="['pending', 'accepted'].includes(o.status)"
              class="text-link"
              :disabled="busy"
              @click="orderAction(o, 'cancel')"
            >
              取消心意</button
            ><button
              v-if="o.partnerId === uid && o.status === 'pending'"
              class="primary"
              :disabled="busy"
              @click="orderAction(o, 'accept')"
            >
              接下这份心意</button
            ><button
              v-if="o.partnerId === uid && o.status === 'accepted'"
              class="primary"
              :disabled="busy"
              @click="orderAction(o, 'complete')"
            >
              确认承诺 · 放入券包</button
            ><button
              v-if="o.status === 'completed' && o.userId === uid"
              class="outline"
              @click="tab = 'coupons'"
            >
              去券包
            </button>
          </div>
        </footer>
      </article>
    </main>

    <main v-else-if="tab === 'coupons'" class="inner-page">
      <div class="page-heading">
        <div>
          <h1>我的心意券</h1>
          <p>把约定留在这里，把喜欢用在日常。</p>
        </div>
        <button class="text-link" @click="tab = 'me'">返回我的小馆</button>
      </div>
      <div class="tabs">
        <button
          :class="{ active: couponFilter === 'available' }"
          @click="couponFilter = 'available'"
        >
          待使用</button
        ><button :class="{ active: couponFilter === 'used' }" @click="couponFilter = 'used'">
          已使用
        </button>
      </div>
      <div class="coupon-grid">
        <article v-for="c in coupons" :key="c.id" class="coupon">
          <Icon name="heart" />
          <div>
            <h2>{{ c.name }}</h2>
            <p>来自 {{ profile?.partner?.name }} 的一份承诺</p>
            <small>{{ date(c.createdAt) }} · {{ status[c.status] }}</small
            ><small v-if="c.usedAt">使用于 {{ date(c.usedAt) }}</small>
          </div>
          <button
            v-if="c.status === 'available'"
            class="primary"
            :disabled="busy"
            @click="redeem(c)"
          >
            使用券
          </button>
        </article>
      </div>
      <div v-if="!coupons.length" class="empty">
        <h3>{{ couponFilter === 'available' ? '心意券还在路上' : '还没有使用过心意券' }}</h3>
        <p>另一半确认承诺后，券就会出现在这里。</p>
        <button class="outline" @click="tab = 'orders'">查看心意订单</button>
      </div>
    </main>

    <main v-else class="inner-page">
      <div class="page-heading">
        <div>
          <h1>我的小馆</h1>
          <p>小馆不大，刚好装下我们。</p>
        </div>
        <a href="/couple/admin/" class="text-link">管理小馆 <Icon name="arrow" /></a>
      </div>
      <div v-if="!profile" class="login-panel">
        <img :src="'/couple/art/tea.svg'" alt="一杯为你备好的茶" />
        <h2>给偏爱，留一个位置</h2>
        <p>
          {{
            catalog.demo
              ? '浏览器体验使用两位示例角色；真实微信登录请在小程序内完成。'
              : '请在微信小程序中登录，开启你们的小馆。'
          }}
        </p>
        <button v-if="catalog.demo" class="primary" :disabled="busy" @click="login()">
          以小茶的身份入座
        </button>
      </div>
      <template v-else
        ><section class="profile-strip">
          <div class="couple-people">
            <span class="avatar large">{{ profile.name.slice(0, 1) }}</span>
            <div>
              <h2>
                {{ profile.name }} <small>与</small> {{ profile.partner?.name || '等待另一半' }}
              </h2>
              <p>
                {{
                  profile.partner
                    ? '两个人，一间小馆，一起慢慢喜欢。'
                    : '把邀请码告诉另一半，让小馆热闹起来。'
                }}
              </p>
            </div>
          </div>
          <div class="balance">
            <span>我的爱心币</span><strong>{{ profile.balance }}</strong
            ><button
              :disabled="busy || !profile.canClaim"
              class="outline"
              @click="act(() => api(`claim/${uid}`, 'POST'), '收下今天的心意')"
            >
              {{ profile.canClaim ? `领取每日 ${catalog.config.dailyCoins} 币` : '今日心意已领取' }}
            </button>
          </div>
        </section>
        <section class="profile-links">
          <button @click="tab = 'coupons'">
            <Icon name="heart" /><span
              >我的心意券<small
                >{{
                  profile.coupons.filter((c) => c.status === 'available').length
                }}
                张待使用</small
              ></span
            ><Icon name="arrow" /></button
          ><button @click="tab = 'orders'">
            <Icon name="order" /><span
              >我们的订单<small>{{ profile.orders.length }} 份小欢喜</small></span
            ><Icon name="arrow" />
          </button>
        </section>
        <section class="profile-settings">
          <div>
            <h2>小馆名片</h2>
            <form
              @submit.prevent="
                act(() => api(`profile/${uid}`, 'POST', { name: nickname }), '昵称已更新')
              "
            >
              <label for="nickname">我的昵称</label
              ><input id="nickname" v-model="nickname" maxlength="20" /><button
                class="outline"
                :disabled="busy || !nickname.trim()"
              >
                保存昵称
              </button>
            </form>
            <p>
              我的邀请码 <strong>{{ profile.invite }}</strong>
            </p>
            <form
              v-if="!profile.partner"
              @submit.prevent="
                act(() => api(`pair/${uid}`, 'POST', { invite }), '两个人的小馆开张啦')
              "
            >
              <label for="invite">另一半的邀请码</label
              ><input id="invite" v-model="invite" maxlength="16" /><button
                class="primary"
                :disabled="busy || !invite.trim()"
              >
                绑定另一半
              </button>
            </form>
            <p v-if="catalog.demo" class="demo-switch">
              体验角色：{{ profile.name }}
              <button :disabled="busy" @click="login(uid === 'demo-a' ? 'demo-b' : 'demo-a')">
                切换到另一半
              </button>
            </p>
          </div>
          <div>
            <h2>小馆约定</h2>
            <p>爱心币只用于模拟互动，不能充值或提现。</p>
            <p>
              每一份心意，都以双方愿意为前提。时间和方式一起商量，任何一方都可取消未完成的订单。
            </p>
            <p>心意券是双方的小约定，不是真实商品、付款凭证或发货承诺。</p>
          </div>
        </section>
        <section class="timeline">
          <h2>我们的互动记录</h2>
          <div v-for="e in profile.events" :key="e.id">
            <span>{{ date(e.createdAt) }}</span>
            <p>{{ e.text }}</p>
            <strong v-if="e.delta !== undefined"
              >{{ e.delta > 0 ? '+' : '' }}{{ e.delta }} 币</strong
            >
          </div>
          <p v-if="!profile.events.length">还没有记录。今天，先送出一份小心意吧。</p>
        </section></template
      >
    </main>

    <div v-if="tab === 'menu'" class="cart-dock">
      <div class="cart-summary">
        <Icon name="bag" />
        <div>
          <strong>{{ quantity ? `已选 ${quantity} 份心意` : '小小一份，也是偏爱' }}</strong
          ><small>{{ quantity ? '仅使用虚拟爱心币' : '去菜单里，挑一份喜欢吧' }}</small>
        </div>
      </div>
      <div class="cart-total">
        <span
          ><strong>{{ total }}</strong> 爱心币</span
        ><button
          class="primary"
          :disabled="!quantity || busy || catalog.config.maintenance"
          @click="openCheckout"
        >
          选好了 <Icon name="arrow" />
        </button>
      </div>
    </div>
    <nav class="mobile-nav" aria-label="移动导航">
      <button v-for="n in nav" :key="n.id" :class="{ selected: tab === n.id }" @click="tab = n.id">
        <Icon :name="n.icon" /><span>{{ n.name }}</span>
      </button>
    </nav>

    <el-dialog
      v-model="checkout"
      title="把心意送给你"
      width="520px"
      class="checkout-dialog"
      :close-on-click-modal="false"
      :close-on-press-escape="!busy"
      :show-close="!busy"
      ><p class="checkout-to">送给 {{ profile?.partner?.name }} · 仅使用虚拟爱心币</p>
      <div v-for="l in lines" :key="l.product.id" class="checkout-line">
        <img :src="`/couple/art/${l.product.art}.svg`" alt="" />
        <div>
          <strong>{{ l.product.name }}</strong
          ><small>{{ l.product.price }} 爱心币 / 份</small>
        </div>
        <div class="stepper">
          <button :disabled="busy" @click="add(l.product, -1)">−</button>{{ l.quantity
          }}<button :disabled="busy" @click="add(l.product)">+</button>
        </div>
      </div>
      <label for="order-note">留句悄悄话</label
      ><textarea
        id="order-note"
        v-model="note"
        maxlength="200"
        :disabled="busy"
        placeholder="比如：今晚，想和你一起散步。"
        @input="changeNote"
      />
      <div class="checkout-total">
        <span>可用 {{ profile?.balance }} 爱心币</span><strong>共 {{ total }} 爱心币</strong>
      </div>
      <p>另一半接下并确认承诺后，互动券会放入你的券包。取消未完成订单会退回爱心币。</p>
      <template #footer
        ><button
          class="primary wide"
          :disabled="busy || !quantity || total > (profile?.balance || 0)"
          @click="submit"
        >
          {{
            busy
              ? '正在送出，请稍候…'
              : total > (profile?.balance || 0)
                ? '爱心币不足'
                : '确认送出心意'
          }}
        </button></template
      ></el-dialog
    >
    <el-dialog :model-value="!!detail" title="这一份心意" width="460px" @close="detail = null"
      ><template v-if="detail"
        ><img class="detail-art" :src="`/couple/art/${detail.art}.svg`" :alt="detail.name" />
        <h2>{{ detail.name }}</h2>
        <p>{{ detail.description }}</p>
        <p>每日限 {{ detail.limit }} 份 · 余量 {{ detail.stock }} 份</p>
        <button
          class="primary wide"
          :disabled="!detail.stock || catalog.config.maintenance"
          @click="
            add(detail);
            detail = null;
          "
        >
          {{ detail.price }} 爱心币 · 加入心意单
        </button></template
      ></el-dialog
    >
  </div>
</template>
