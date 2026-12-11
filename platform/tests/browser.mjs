import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { createServer } from 'node:net';
let base = process.env.TEST_URL;
let server, temporary;
if (!process.env.TEST_URL) {
  const reservation = createServer();
  await new Promise((r) => reservation.listen(0, '127.0.0.1', r));
  const port = reservation.address().port;
  await new Promise((r) => reservation.close(r));
  base = `http://127.0.0.1:${port}/couple/`;
  temporary = await mkdtemp(join(tmpdir(), 'tea-ui-'));
  server = spawn(process.execPath, ['dist/server/main.js'], {
    cwd: process.cwd(),
    windowsHide: true,
    stdio: 'ignore',
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(port),
      DATA_DIR: temporary,
      DATABASE_URL: '',
      DEMO_MODE: 'true',
    },
  });
  let ready = false;
  for (let n = 0; n < 150; n++) {
    try {
      if ((await fetch(base + 'api/health')).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  if (!ready) {
    server.kill();
    throw new Error('Isolated UI test server did not start');
  }
}
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});
await mkdir('artifacts', { recursive: true });
const errors = [];
const categoryName = '验收' + Date.now().toString().slice(-7);
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.on('pageerror', (e) => errors.push(e.message));
const nav = (name) => page.locator('.desktop-nav').getByRole('button', { name, exact: true });
try {
  await page.goto(base);
  await page.getByRole('button', { name: '添加抱抱续杯', exact: true }).waitFor();
  await page.screenshot({ path: 'artifacts/menu-1440.png', fullPage: true });
  await nav('我的小馆').click();
  await page.getByRole('button', { name: '以小茶的身份入座' }).click();
  await page.getByRole('button', { name: '切换到另一半' }).waitFor();
  await page.getByLabel('我的昵称').fill('小茶');
  await page.getByRole('button', { name: '保存昵称', exact: true }).click();
  await page.getByText('昵称已更新', { exact: true }).waitFor();
  await nav('点一份偏爱').click();
  await page.getByRole('button', { name: '添加抱抱续杯', exact: true }).click();
  await page.getByRole('button', { name: '选好了', exact: true }).click();
  await page.getByLabel('留句悄悄话').fill('浏览器验收：今晚抱抱');
  await page.screenshot({ path: 'artifacts/checkout.png' });
  await page.getByRole('button', { name: '确认送出心意', exact: true }).click();
  await page.getByText('悄悄话：浏览器验收：今晚抱抱').first().waitFor();
  await nav('我的小馆').click();
  await page.getByRole('button', { name: '切换到另一半' }).click();
  await page.locator('.couple-people h2').filter({ hasText: '小狗' }).waitFor();
  // Wait for refreshed profile before entering the order queue.
  await page.waitForFunction(() =>
    document.querySelector('.account-button')?.textContent?.includes('小狗'),
  );
  await nav('心意订单').click();
  const incoming = page.locator('.order-card').filter({ hasText: '浏览器验收：今晚抱抱' }).first();
  await incoming.getByRole('button', { name: '接下这份心意' }).click();
  await incoming.getByRole('button', { name: '确认承诺 · 放入券包' }).click();
  await incoming.getByText('已放入券包', { exact: true }).waitFor();
  await nav('我的小馆').click();
  await page.getByRole('button', { name: '切换到另一半' }).click();
  await page.waitForFunction(() =>
    document.querySelector('.account-button')?.textContent?.includes('小茶'),
  );
  await page.getByRole('button', { name: /我的心意券/ }).click();
  await page.locator('.coupon').first().getByRole('button', { name: '使用券' }).click();
  await page.getByRole('button', { name: '约好啦，使用' }).click();
  await page.getByRole('button', { name: '已使用', exact: true }).click();
  await page.locator('.coupon').filter({ hasText: '抱抱续杯' }).first().waitFor();
  await nav('两个人的事').click();
  await page.getByLabel('写一张愿望便笺').fill('浏览器验收：一起看第一场雪');
  await page.getByRole('button', { name: '留在小馆', exact: true }).click();
  await page.getByText('浏览器验收：一起看第一场雪', { exact: true }).first().waitFor();
  await page.screenshot({ path: 'artifacts/wish-wall.png', fullPage: true });
  await page.goto(base + 'admin/');
  await page.getByRole('button', { name: '新增项目' }).waitFor();
  await page.locator('.admin-product').first().waitFor();
  await page.locator('.el-loading-mask').waitFor({ state: 'hidden' });
  await page.screenshot({ path: 'artifacts/admin-1440.png', fullPage: true });
  await page.getByRole('button', { name: '菜单分类', exact: true }).click();
  await page.getByRole('button', { name: '新增分类' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input').nth(0).fill(categoryName);
  await dialog.locator('input').nth(1).fill('确认数据已保存');
  await dialog.getByRole('button', { name: '保存到数据库' }).click();
  await page.getByRole('cell', { name: categoryName, exact: true }).waitFor();
  await page.reload();
  await page.getByRole('button', { name: '菜单分类', exact: true }).click();
  await page.getByRole('cell', { name: categoryName, exact: true }).waitFor();
  const r = page.getByRole('row').filter({ hasText: categoryName }).first();
  await r.getByRole('button', { name: '编辑' }).click();
  await page.getByRole('dialog').locator('.el-switch').click();
  await page.getByRole('button', { name: '保存到数据库' }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  for (const width of [768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(base);
    await page.getByRole('button', { name: '添加抱抱续杯', exact: true }).waitFor();
    await page.screenshot({ path: `artifacts/menu-${width}.png`, fullPage: true });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `Menu overflow at ${width}`,
    );
    if (width === 390) {
      await page.locator('.mobile-nav').getByRole('button', { name: '两个人的事' }).click();
      await page.getByRole('button', { name: '小狗出气筒', exact: true }).click();
      await page.getByRole('button', { name: '轻拍小狗，放下烦恼 · 0' }).click();
      await page.getByText('慢慢呼吸，你已经做得很好了。').waitFor();
    }
    await page.goto(base + 'admin/');
    await page.locator('.admin-product').first().waitFor();
    await page.locator('.el-loading-mask').waitFor({ state: 'hidden' });
    await page.screenshot({ path: `artifacts/admin-${width}.png`, fullPage: true });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `Admin overflow at ${width}`,
    );
  }
  assert.deepEqual(errors, []);
  console.log(
    'PASS browser: dual-person order, coupon, wish wall, vent, admin database write/reload, desktop/tablet/mobile, no JS errors or page overflow.',
  );
  await page.goto(base);
  await page.getByRole('button', { name: '添加抱抱续杯', exact: true }).waitFor();
  await page.getByLabel('搜索互动项目').fill('菜单中不存在的心意');
  await page.getByRole('heading', { name: '这份心意还没上菜单' }).waitFor();
  await page.route('**/couple/api/catalog', (route) => route.abort());
  await page.reload();
  await page.getByRole('alert').filter({ hasText: '网络有点慢' }).waitFor();
  await page.unroute('**/couple/api/catalog');
  await page.getByRole('button', { name: '重新连接' }).click();
  await page.getByRole('button', { name: '添加抱抱续杯', exact: true }).waitFor();
  console.log('PASS empty search and network failure/retry recovery.');
} finally {
  await browser.close();
  if (server) {
    const exited = once(server, 'exit');
    server.kill();
    await exited;
  }
  if (temporary && resolve(temporary).startsWith(resolve(tmpdir()) + sep + 'tea-ui-'))
    await rm(temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
