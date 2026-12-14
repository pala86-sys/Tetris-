/** 由 assets/icons/icon.svg 產生 PWA 用的 PNG（使用本機 Edge，不下載瀏覽器） */
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const dir = new URL('../assets/icons/', import.meta.url);
const source = await readFile(new URL('icon.svg', dir), 'utf8');
// maskable：滿版底色，圖案縮到安全區（中央 80% 圓）內
const maskable = source.replace('rx="112" ', '').replace(/(<rect width="512" height="512"[^>]*\/>)([\s\S]*)<\/svg>/, '$1<g transform="translate(51.2 51.2) scale(.8)">$2</g></svg>');

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage();
for (const [name, size, svg] of [['icon-192.png', 192, source], ['icon-512.png', 512, source], ['maskable-512.png', 512, maskable]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  await writeFile(new URL(name, dir), await page.screenshot({ omitBackground: true }));
  console.log(name);
}
await browser.close();
