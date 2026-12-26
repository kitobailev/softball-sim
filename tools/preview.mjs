// Takes the picture that chat apps show with the link, from the title screen itself. Build first, then run this again after changing the title.
import { statSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const OUT = 'public/preview.jpg';
const server = await preview({ preview: { port: 4310, strictPort: true } });
const browser = await chromium.launch({ channel: 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' });
  await page.goto('http://localhost:4310/?debug');
  await page.waitForSelector('.home .waiting');
  // Only the picture and the name, big enough to read when it is an inch wide, and in the middle because some apps cut the ends off.
  await page.addStyleTag({ content: `
    .home > .col { display: none !important; }
    .home.front.split { grid-template-columns: 1fr; }
    .home .title { justify-self: center; justify-items: center; }
    .home .title h1 { font-size: calc(25 * var(--u)); align-self: center; white-space: nowrap; text-shadow: calc(2 * var(--u)) calc(2 * var(--u)) 0 #20242f, calc(-1 * var(--u)) 0 0 #20242f, 0 calc(-1 * var(--u)) 0 #20242f; }
    .home .title p { font-size: calc(10 * var(--u)); }` });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: OUT, type: 'jpeg', quality: 82 });
  console.log(`${OUT}: ${Math.round(statSync(OUT).size / 1024)} KB`);
} finally {
  await browser.close();
  await server.close();
}
