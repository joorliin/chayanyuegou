<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { api, date, status } from './api';
import Icon from './Icon.vue';
const tab = ref('products'),
  loading = ref(true),
  busy = ref(false),
  error = ref(''),
  search = ref(''),
  data = ref<any>(null),
  form = ref<any>(null),
  editId = ref('new'),
  editKind = ref('');
const tabs: Record<string, string> = {
  products: '互动项目',
  categories: '菜单分类',
  orders: '心意订单',
  users: '小馆用户',
  logs: '操作日志',
  config: '基础配置',
};
const rows = computed(() =>
  (data.value?.[tab.value] || []).filter(
    (r: any) =>
      !search.value || JSON.stringify(r).toLowerCase().includes(search.value.toLowerCase()),
  ),
);
async function load() {
  loading.value = true;
  error.value = '';
  try {
    data.value = await api('admin');
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    loading.value = false;
  }
}
function edit(row?: any) {
  editKind.value = tab.value;
  editId.value = row?.id || 'new';
  const defaults: any = {
    products: {
      name: '',
      categoryId: data.value.categories[0]?.id || '',
      subtitle: '',
      description: '',
      price: 20,
      stock: 99,
      limit: 5,
      sort: 10,
      active: true,
      art: 'tea',
      tag: '',
    },
    categories: { name: '', subtitle: '', sort: 10, active: true },
  };
  if (tab.value === 'users') {
    form.value = { name: row.name, delta: 0, reason: '' };
    return;
  }
  const { id, ...value } = row || defaults[tab.value];
  form.value = { ...value };
}
async function save() {
  busy.value = true;
  try {
    await api(`admin/${editKind.value}/${editId.value}`, 'PATCH', form.value);
    form.value = null;
    ElMessage.success('已保存到数据库');
    await load();
  } catch (e) {
    ElMessage.error((e as Error).message);
  } finally {
    busy.value = false;
  }
}
async function orderAction(row: any, action: string) {
  try {
    await ElMessageBox.confirm(
      `确认${action === 'cancel' ? '取消并退回爱心币' : action === 'accept' ? '接下这份心意' : '确认承诺并生成互动券'}？`,
      '处理订单',
      { confirmButtonText: '确认', cancelButtonText: '返回' },
    );
  } catch {
    return;
  }
  busy.value = true;
  try {
    await api(`admin/orders/${row.id}`, 'POST', { action });
    ElMessage.success('订单已更新');
    await load();
  } catch (e) {
    ElMessage.error((e as Error).message);
  } finally {
    busy.value = false;
  }
}
function settings() {
  editKind.value = 'config';
  editId.value = 'main';
  form.value = { ...data.value.config };
}
onMounted(load);
</script>
<template>
  <div class="admin-shell">
    <aside class="admin-sidebar">
      <a href="/couple/" class="brand"
        ><span class="brand-mark">茶<small>犬</small></span
        ><span>茶颜悦狗<small>小馆管理</small></span></a
      >
      <nav aria-label="后台导航">
        <button
          v-for="(name, key) in tabs"
          :key="key"
          :class="{ selected: tab === key }"
          @click="
            tab = key;
            search = '';
          "
        >
          {{ name }}
        </button>
      </nav>
      <a href="/couple/" class="text-link"><Icon name="arrow" /> 回到两人小馆</a>
      <p>简易管理 · 修改直接入库<br />仅虚拟互动，无支付与发货</p>
    </aside>
    <main class="admin-main" v-loading="loading">
      <header class="page-heading">
        <div>
          <h1>{{ tabs[tab] }}</h1>
          <p>
            {{
              tab === 'products'
                ? '今天供应哪些小欢喜，由你决定。'
                : '小馆的每一份心意，都有迹可循。'
            }}
          </p>
        </div>
        <div class="actions">
          <button class="outline" @click="load" :disabled="loading">刷新数据</button
          ><button
            v-if="['products', 'categories'].includes(tab)"
            class="primary"
            @click="edit()"
            :disabled="!data"
          >
            新增{{ tab === 'products' ? '项目' : '分类' }}
          </button>
        </div>
      </header>
      <div v-if="error" class="error-banner" role="alert">
        {{ error }} <button @click="load">重试</button>
      </div>
      <template v-if="data"
        ><section class="admin-stats" aria-label="数据看板">
          <div>
            <span>累计心意订单</span><strong>{{ data.stats.orders }}</strong>
          </div>
          <div>
            <span>等待回应</span><strong>{{ data.stats.pending }}</strong>
          </div>
          <div>
            <span>已使用互动券</span><strong>{{ data.stats.couponUses }}</strong>
          </div>
          <div>
            <span>近 7 天活跃用户</span><strong>{{ data.stats.activeUsers }}</strong>
          </div>
        </section>
        <section class="sales-strip">
          <h2>分类点单量</h2>
          <span v-for="c in data.stats.categories" :key="c.name"
            >{{ c.name }} <strong>{{ c.quantity }}</strong> 份</span
          ><small>不含已取消订单</small>
        </section>
        <template v-if="tab !== 'config'"
          ><div class="admin-toolbar">
            <label class="search"
              ><Icon name="search" /><input
                v-model="search"
                :placeholder="`搜索${tabs[tab]}`"
                :aria-label="`搜索${tabs[tab]}`" /></label
            ><span>{{ rows.length }} 条记录</span>
          </div>
          <el-table
            :data="rows"
            class="data-table"
            empty-text="还没有记录"
            style="width: 100%"
            :row-key="'id'"
          >
            <template v-if="tab === 'products'"
              ><el-table-column label="互动项目" min-width="220"
                ><template #default="{ row }"
                  ><div class="admin-product">
                    <img :src="`/couple/art/${row.art}.svg`" alt="" />
                    <div>
                      <strong>{{ row.name }}</strong
                      ><small>{{ row.subtitle }}</small>
                    </div>
                  </div></template
                ></el-table-column
              ><el-table-column label="分类" min-width="100"
                ><template #default="{ row }">{{
                  data.categories.find((c: any) => c.id === row.categoryId)?.name || '—'
                }}</template></el-table-column
              ><el-table-column
                prop="price"
                label="爱心币"
                align="right"
                width="90"
              /><el-table-column
                prop="stock"
                label="余量"
                align="right"
                width="75"
              /><el-table-column
                prop="limit"
                label="日限购"
                align="right"
                width="80"
              /><el-table-column
                prop="sort"
                label="排序"
                align="right"
                width="70"
              /><el-table-column label="状态" width="90"
                ><template #default="{ row }"
                  ><span class="status" :class="row.active ? 'completed' : 'cancelled'">{{
                    row.active ? '已上架' : '已下架'
                  }}</span></template
                ></el-table-column
              ><el-table-column label="操作" width="75" fixed="right"
                ><template #default="{ row }"
                  ><button class="table-action" @click="edit(row)">编辑</button></template
                ></el-table-column
              ></template
            >
            <template v-else-if="tab === 'categories'"
              ><el-table-column prop="name" label="分类名称" min-width="130" /><el-table-column
                prop="subtitle"
                label="分类文案"
                min-width="200"
              /><el-table-column
                prop="sort"
                label="排序"
                align="right"
                width="90"
              /><el-table-column label="状态" width="110"
                ><template #default="{ row }">{{
                  row.active ? '展示中' : '已隐藏'
                }}</template></el-table-column
              ><el-table-column label="操作" width="80"
                ><template #default="{ row }"
                  ><button class="table-action" @click="edit(row)">编辑</button></template
                ></el-table-column
              ></template
            >
            <template v-else-if="tab === 'orders'"
              ><el-table-column label="心意 / 编号" min-width="240"
                ><template #default="{ row }"
                  ><strong>{{
                    row.items.map((i: any) => `${i.name} ×${i.quantity}`).join('、')
                  }}</strong
                  ><small class="block">{{ row.id }}</small
                  ><small v-if="row.note">备注：{{ row.note }}</small></template
                ></el-table-column
              ><el-table-column label="双方" min-width="140"
                ><template #default="{ row }"
                  >{{ data.users.find((u: any) => u.id === row.userId)?.name }} →
                  {{ data.users.find((u: any) => u.id === row.partnerId)?.name }}</template
                ></el-table-column
              ><el-table-column
                prop="total"
                label="爱心币"
                width="90"
                align="right"
              /><el-table-column label="状态" width="115"
                ><template #default="{ row }">{{ status[row.status] }}</template></el-table-column
              ><el-table-column label="时间" width="130"
                ><template #default="{ row }">{{ date(row.createdAt) }}</template></el-table-column
              ><el-table-column label="处理" min-width="150"
                ><template #default="{ row }"
                  ><button
                    v-if="row.status === 'pending'"
                    class="table-action"
                    :disabled="busy"
                    @click="orderAction(row, 'accept')"
                  >
                    接下</button
                  ><button
                    v-if="row.status === 'accepted'"
                    class="table-action"
                    :disabled="busy"
                    @click="orderAction(row, 'complete')"
                  >
                    确认承诺</button
                  ><button
                    v-if="['pending', 'accepted'].includes(row.status)"
                    class="table-action"
                    :disabled="busy"
                    @click="orderAction(row, 'cancel')"
                  >
                    取消退币
                  </button></template
                ></el-table-column
              ></template
            >
            <template v-else-if="tab === 'users'"
              ><el-table-column prop="name" label="昵称" min-width="130" /><el-table-column
                prop="invite"
                label="邀请码"
                min-width="110"
              /><el-table-column label="另一半" min-width="130"
                ><template #default="{ row }">{{
                  data.users.find((u: any) => u.id === row.partnerId)?.name || '未绑定'
                }}</template></el-table-column
              ><el-table-column
                prop="balance"
                label="爱心币余额"
                align="right"
                min-width="120"
              /><el-table-column label="最近活跃" min-width="160"
                ><template #default="{ row }">{{ date(row.lastSeen) }}</template></el-table-column
              ><el-table-column label="操作" min-width="100"
                ><template #default="{ row }"
                  ><button class="table-action" @click="edit(row)">调整用户</button></template
                ></el-table-column
              ></template
            >
            <template v-else
              ><el-table-column prop="action" label="操作" min-width="140" /><el-table-column
                prop="detail"
                label="变更内容"
                min-width="300"
              /><el-table-column prop="target" label="对象" min-width="180" /><el-table-column
                label="时间"
                min-width="160"
                ><template #default="{ row }">{{ date(row.createdAt) }}</template></el-table-column
              ></template
            >
          </el-table></template
        >
        <section v-else class="config-panel">
          <h2>小馆基础配置</h2>
          <dl>
            <template
              v-for="(name, key) in {
                name: '小馆名称',
                announcement: '营业公告',
                dailyCoins: '每日赠币',
                initialCoins: '新用户赠币',
                maintenance: '暂停点单',
              }"
              :key="key"
              ><dt>{{ name }}</dt>
              <dd>
                {{
                  typeof data.config[key] === 'boolean'
                    ? data.config[key]
                      ? '是'
                      : '否'
                    : data.config[key]
                }}
              </dd></template
            >
          </dl>
          <button class="primary" @click="settings">编辑配置</button>
        </section>
        <p class="admin-footnote">
          数据来自当前数据库。示例角色仅在体验模式中提供；爱心币不具备货币价值。
        </p></template
      >
    </main>
    <el-dialog
      :model-value="!!form"
      :title="
        editKind === 'config'
          ? '基础配置'
          : editId === 'new'
            ? '新增' + (editKind === 'products' ? '互动项目' : '分类')
            : '编辑' + (editKind === 'users' ? '用户' : '内容')
      "
      width="560px"
      :close-on-click-modal="false"
      :show-close="!busy"
      @close="form = null"
      ><el-form v-if="form" :model="form" label-position="top" @submit.prevent="save">
        <el-form-item label="名称 / 昵称"
          ><el-input v-model="form.name" maxlength="24"
        /></el-form-item>
        <template v-if="editKind === 'products'"
          ><el-form-item label="分类"
            ><el-select v-model="form.categoryId"
              ><el-option
                v-for="c in data.categories"
                :key="c.id"
                :value="c.id"
                :label="c.name" /></el-select></el-form-item
          ><el-form-item label="一句话介绍"
            ><el-input v-model="form.subtitle" maxlength="60" /></el-form-item
          ><el-form-item label="互动说明"
            ><el-input type="textarea" v-model="form.description" :rows="3" maxlength="500"
          /></el-form-item>
          <div class="form-grid">
            <el-form-item label="爱心币"
              ><el-input-number
                v-model="form.price"
                :min="0"
                :max="10000"
                :precision="0" /></el-form-item
            ><el-form-item label="余量"
              ><el-input-number
                v-model="form.stock"
                :min="0"
                :max="100000"
                :precision="0" /></el-form-item
            ><el-form-item label="每人每日限点"
              ><el-input-number
                v-model="form.limit"
                :min="1"
                :max="99"
                :precision="0" /></el-form-item
            ><el-form-item label="排序（小的在前）"
              ><el-input-number v-model="form.sort" :min="0" :max="9999" :precision="0"
            /></el-form-item>
          </div>
          <el-form-item label="插画"
            ><el-select v-model="form.art"
              ><el-option
                v-for="(name, key) in {
                  tea: '茶壶',
                  hug: '抱抱',
                  moon: '月下',
                  movie: '电影',
                  bowl: '晚餐',
                  letter: '书信',
                  flower: '花枝',
                }"
                :key="key"
                :value="key"
                :label="name" /></el-select></el-form-item
          ><el-form-item label="推荐标签"
            ><el-input v-model="form.tag" maxlength="16" /></el-form-item
          ><el-form-item label="上架"><el-switch v-model="form.active" /></el-form-item
        ></template>
        <template v-if="editKind === 'categories'"
          ><el-form-item label="分类文案"
            ><el-input v-model="form.subtitle" maxlength="40" /></el-form-item
          ><el-form-item label="排序（小的在前）"
            ><el-input-number
              v-model="form.sort"
              :min="0"
              :max="9999"
              :precision="0" /></el-form-item
          ><el-form-item label="展示"><el-switch v-model="form.active" /></el-form-item
        ></template>
        <template v-if="editKind === 'users'"
          ><el-form-item label="爱心币调整量（负数为扣减）"
            ><el-input-number
              v-model="form.delta"
              :min="-10000"
              :max="10000"
              :precision="0" /></el-form-item
          ><el-form-item label="调整原因（必填，写入日志）"
            ><el-input v-model="form.reason" maxlength="100" /></el-form-item
        ></template>
        <template v-if="editKind === 'config'"
          ><el-form-item label="营业公告"
            ><el-input v-model="form.announcement" maxlength="120" /></el-form-item
          ><el-form-item label="每日赠币"
            ><el-input-number
              v-model="form.dailyCoins"
              :min="0"
              :max="1000"
              :precision="0" /></el-form-item
          ><el-form-item label="新用户赠币"
            ><el-input-number
              v-model="form.initialCoins"
              :min="0"
              :max="10000"
              :precision="0" /></el-form-item
          ><el-form-item label="暂停新订单"><el-switch v-model="form.maintenance" /></el-form-item
        ></template>
        <button class="primary wide" :disabled="busy" type="submit">
          {{ busy ? '保存中…' : '保存到数据库' }}
        </button></el-form
      ></el-dialog
    >
  </div>
</template>
