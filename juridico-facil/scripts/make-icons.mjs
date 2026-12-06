// Gera os ícones PNG a partir de public/icons/logo.svg (usa o Chromium do Playwright).
import { chromium } from './pw.mjs';
import { readFileSync, writeFileSync } from 'node:fs';

const svg = readFileSync(new URL('../public/icons/logo.svg', import.meta.url), 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
async function render(arquivo, tam, maskable) {
  await page.setViewportSize({ width: tam, height: tam });
  // "maskable" e ícone do iPhone: fundo cheio, sem cantos arredondados
  const conteudo = maskable
    ? `<div style="width:${tam}px;height:${tam}px;background:#4a2c20;display:flex;align-items:center;justify-content:center">${svg.replace('<svg ', `<svg width="${tam * 0.84}" height="${tam * 0.84}" `)}</div>`
    : svg.replace('<svg ', `<svg width="${tam}" height="${tam}" `);
  await page.setContent(`<html><body style="margin:0;background:transparent">${conteudo}</body></html>`);
  writeFileSync(new URL(`../public/icons/${arquivo}`, import.meta.url), await page.screenshot({ clip: { x: 0, y: 0, width: tam, height: tam }, omitBackground: !maskable }));
}
await render('icon-512.png', 512, false);
await render('icon-192.png', 192, false);
await render('icon-maskable-512.png', 512, true);
await render('apple-touch-icon.png', 180, true);
await browser.close();
console.log('ícones gerados');
