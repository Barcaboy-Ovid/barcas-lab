// Renders the static stage posters from the real WebGL scenes: brain + twin × desktop/mobile ×
// dark ("ns") / light theme. A poster is the first paint of its stage and the fallback for
// no-WebGL and save-data visitors, so each theme needs its own.
// Usage (with `npm run build && npx astro preview --host 127.0.0.1 --port 4372` running):
//   node scripts/make-posters.mjs [baseUrl]
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

const base = process.argv[2] || 'http://127.0.0.1:4372/barcas-lab/';
const out = 'public/poster';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
});
const sizes = { d: [1600, 1000], m: [780, 1300] };
for (const [theme, tag] of [['dark', 'ns'], ['light', 'light']]) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${base}?poster&tier=high&theme=${theme}`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.__barcasEngine, null, { timeout: 30000 });
  for (const mode of ['brain', 'site']) {
    for (const [k, [width, height]] of Object.entries(sizes)) {
      const url = await page.evaluate(({ mode, width, height }) => window.__barcasEngine.capture({ mode, width, height }), { mode, width, height });
      const png = Buffer.from(url.split(',')[1], 'base64');
      const file = `${out}/${mode}-${tag}-${k}.webp`;
      await sharp(png).webp({ quality: 74, effort: 6 }).toFile(file);
      console.log('wrote', file);
    }
  }
  await page.close();
}
await browser.close();
