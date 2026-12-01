import {chromium} from '@playwright/test';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']});
const page=await browser.newPage();const failures=[];page.on('pageerror',e=>failures.push(e.message));
for(const url of ['http://127.0.0.1:4321/barcas-lab/','http://127.0.0.1:4321/barcas-lab/atlas/','http://127.0.0.1:4322/','http://127.0.0.1:4322/library/']){
 await page.goto(url); await page.waitForLoadState('networkidle'); const links=await page.locator('a[href]').evaluateAll(es=>es.map(e=>e.href));
 for(const link of links.filter(x=>x.startsWith(new URL(url).origin))){const u=new URL(link);if(u.hash && u.pathname===new URL(url).pathname){if(!await page.evaluate(id=>!!document.getElementById(id),decodeURIComponent(u.hash.slice(1)))) failures.push('Missing anchor '+link);}else{const r=await page.request.get(u.origin+u.pathname);if(!r.ok()) failures.push('Broken link '+link+' '+r.status());}}
}
await page.goto('http://127.0.0.1:4321/barcas-lab/'); await page.waitForTimeout(4000);console.log('WebGL canvas:',await page.locator('.webgl-canvas').count()); await page.locator('[data-mode="site"]').focus();await page.keyboard.press('Enter');if(await page.locator('[data-mode="site"]').getAttribute('aria-pressed')!=='true')failures.push('keyboard toggle failed');console.log('Link/keyboard errors:',failures);await browser.close();if(failures.length)process.exit(1);
