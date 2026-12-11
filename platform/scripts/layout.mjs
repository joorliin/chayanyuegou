import { chromium } from 'playwright';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto('http://127.0.0.1:3100/couple/admin/');
  await page.locator('.admin-product').first().waitFor();
  await page.locator('.el-loading-mask').waitFor({ state: 'hidden' });
  console.log(
    await page.evaluate(() => ({
      width: innerWidth,
      scroll: document.documentElement.scrollWidth,
      elements: [...document.querySelectorAll('body *')]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.right > innerWidth + 1;
        })
        .map((e) => ({
          tag: e.tagName,
          cls: e.className,
          right: Math.round(e.getBoundingClientRect().right),
          width: Math.round(e.getBoundingClientRect().width),
        }))
        .slice(0, 25),
    })),
  );
} finally {
  await browser.close();
}
