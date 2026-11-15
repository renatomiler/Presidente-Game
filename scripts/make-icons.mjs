// Gera os ícones PNG do app a partir de um SVG (usa o Chromium do Playwright).
import { chromium } from './pw.mjs';
import { writeFileSync } from 'node:fs';

const svg = (maskable) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
<defs>
 <radialGradient id="f" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="#1a5c3e"/><stop offset=".6" stop-color="#0d3826"/><stop offset="1" stop-color="#05170e"/></radialGradient>
 <linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1bf"/><stop offset=".5" stop-color="#e2bd5f"/><stop offset="1" stop-color="#9c7326"/></linearGradient>
</defs>
<rect width="512" height="512" fill="url(#f)"/>
${maskable ? '' : '<rect x="18" y="18" width="476" height="476" rx="96" fill="none" stroke="url(#g)" stroke-width="10"/>'}
<g transform="translate(256 270) scale(${maskable ? 0.78 : 0.95})">
 <g transform="rotate(-14) translate(-150 -120)"><rect width="150" height="210" rx="16" fill="#fbf7ec" stroke="#c9b27a" stroke-width="3"/>
  <text x="18" y="52" font-family="Georgia,serif" font-weight="700" font-size="46" fill="#15171a">2</text>
  <path transform="translate(40 70) scale(.7)" d="M50 5C36 25 8 39 8 60c0 13 10 22 22 22 8 0 14-4 18-10-1 10-5 17-12 24h28c-7-7-11-14-12-24 4 6 10 10 18 10 12 0 22-9 22-22C92 39 64 25 50 5z" fill="#15171a"/></g>
 <g transform="rotate(10) translate(-30 -125)"><rect width="150" height="210" rx="16" fill="#fbf7ec" stroke="#c9b27a" stroke-width="3"/>
  <text x="18" y="52" font-family="Georgia,serif" font-weight="700" font-size="46" fill="#c0202c">2</text>
  <path transform="translate(40 72) scale(.7)" d="M50 90C22 68 6 52 6 32 6 17 17 7 30 7c9 0 16 5 20 13 4-8 11-13 20-13 13 0 24 10 24 25 0 20-16 36-44 58z" fill="#c0202c"/></g>
 <g transform="translate(-118 -238) scale(2.36)"><path d="M10 78 4 28l26 22L50 14l20 36 26-22-6 50z" fill="url(#g)" stroke="#5c430f" stroke-width="2"/><rect x="10" y="82" width="80" height="10" rx="3" fill="url(#g)" stroke="#5c430f" stroke-width="2"/></g>
</g></svg>`;

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
async function render(file, size, maskable) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0">${svg(maskable).replace('width="512" height="512"', `width="${size}" height="${size}"`)}</body></html>`);
  writeFileSync(file, await page.screenshot({ clip: { x: 0, y: 0, width: size, height: size } }));
}
await render('public/icons/icon-512.png', 512, false);
await render('public/icons/icon-192.png', 192, false);
await render('public/icons/icon-maskable-512.png', 512, true);
await render('public/icons/apple-touch-icon.png', 180, true);
await browser.close();
console.log('ícones gerados');
