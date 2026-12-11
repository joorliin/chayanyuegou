import { chromium } from 'playwright';
import { mkdir, readFile, readdir } from 'node:fs/promises';
const executablePath =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ executablePath, headless: true });
await mkdir('../assets/couple', { recursive: true });
try {
  for (const file of await readdir('web/public/art')) {
    const garden = file.startsWith('garden');
    const page = await browser.newPage({
      viewport: { width: garden ? 1040 : 480, height: garden ? 660 : 400 },
      deviceScaleFactor: 1,
    });
    const svg = await readFile(`web/public/art/${file}`, 'utf8');
    await page.setContent(
      `<style>html,body{margin:0;background:transparent}svg{width:100%;height:100%;display:block}</style>${svg}`,
    );
    await page.screenshot({
      path: `../assets/couple/${file.replace('.svg', '.png')}`,
      omitBackground: true,
    });
    await page.close();
  }
  console.log('8 native PNG assets created.');
} finally {
  await browser.close();
}
