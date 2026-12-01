// Draws the app icon, splash and favicon from one SVG (a record sliding out of a mint sleeve).
// Run: NODE_PATH=$(npm root -g) node scripts/make-icons.mjs (uses a globally installed Playwright,
// which this repo doesn't depend on).
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');

const grooves = (cx, cy, r) => [0.92, 0.84, 0.76, 0.68, 0.6, 0.52].map((k) => `<circle cx="${cx}" cy="${cy}" r="${r * k}" fill="none" stroke="#3A3346" stroke-width="6"/>`).join('');
const record = (cx, cy, r) => `
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="#18141F"/>${grooves(cx, cy, r)}
  <circle cx="${cx}" cy="${cy}" r="${r * 0.34}" fill="#F08CFF"/>
  <circle cx="${cx}" cy="${cy}" r="${r * 0.2}" fill="none" stroke="#3DDBAE" stroke-width="${r * 0.05}"/>
  <circle cx="${cx}" cy="${cy}" r="${r * 0.045}" fill="#18141F"/>`;

const icon = (bg) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  ${bg ? `<rect width="1024" height="1024" fill="#FBF6EC"/>` : ''}
  ${record(640, 512, 290)}
  <rect x="112" y="242" width="540" height="540" rx="40" fill="#3DDBAE"/>
  <path d="M202 590 q55 -66 110 0 t110 0 t110 0" fill="none" stroke="#221C2E" stroke-width="38" stroke-linecap="round"/>
  <path d="M202 680 q55 -66 110 0 t110 0 t110 0" fill="none" stroke="#221C2E" stroke-width="38" stroke-linecap="round" opacity="0.3"/>
</svg>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
async function shot(svg, path, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('width="1024" height="1024"', `width="${size}" height="${size}"`)}</body></html>`);
  await page.screenshot({ path, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}
await shot(icon(true), 'assets/icon.png', 1024);
await shot(icon(false), 'assets/splash.png', 1024);
await shot(icon(true), 'assets/favicon.png', 96);
await browser.close();
console.log('assets written');
