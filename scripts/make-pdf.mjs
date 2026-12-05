// 把曲库里的一首谱子存成 A4 的 PDF。
// 用法：先 npm run dev，再 node scripts/make-pdf.mjs <曲子 id> [输出文件] [唱名方式]
//   曲子 id 见 public/scores/index.json；唱名方式：number（默认，简谱数字）/ fixed / movable / name / none
// 默认用本机的 Edge；设了 E2E_BROWSER 就用它指的浏览器程序。
import { chromium } from 'playwright-core';

const [id, out = `${id}.pdf`, labels = 'number'] = process.argv.slice(2);
if (!id) {
  console.error('用法：node scripts/make-pdf.mjs <曲子 id> [输出文件] [唱名方式]');
  process.exit(1);
}
const base = process.env.SCHWINGT_URL ?? 'http://127.0.0.1:5173/';
const browser = await chromium.launch({
  ...(process.env.E2E_BROWSER ? { executablePath: process.env.E2E_BROWSER } : { channel: 'msedge' }),
  headless: true,
});
const page = await browser.newPage();
await page.goto(`${base}print.html?score=${encodeURIComponent(id)}&labels=${labels}`);
await page.waitForFunction(() => window.__printReady || window.__printError, null, { timeout: 60000 });
const error = await page.evaluate(() => window.__printError);
if (error) {
  console.error(`排不出来：${error}`);
  await browser.close();
  process.exit(1);
}
const pages = await page.evaluate(() => window.__printReady);
await page.pdf({ path: out, format: 'A4', printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
await browser.close();
console.log(`已生成 ${out}（${pages} 页）`);
