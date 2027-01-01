import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { type Page, chromium, webkit } from 'playwright-core';
import type { AppOptions } from '../../src/app.ts';
import { serve } from './client.ts';

/** Politique envoyée par le proxy en production, avec l'adresse locale pour les WebSockets. */
const POLICY = [
  "default-src 'self'", "connect-src 'self' ws://127.0.0.1:*", "img-src 'self' data:", "media-src 'self' data:",
  "frame-ancestors 'none'", "base-uri 'none'", "object-src 'none'", "form-action 'self'",
].join('; ');

/** Sur Mac, Chrome démarre d'une copie temporaire de lui-même, parfois incomplète quand plusieurs s'ouvrent ensemble. */
const ALONE = ['--disable-features=MacAppCodeSignClone'];

const dist = (edition: string) => fileURLToPath(new URL(`../../dist/${edition}`, import.meta.url));

/** Vraies pages construites et vrai navigateur. Toute erreur de page ou violation de la politique fait échouer le test. */
export async function browse(t: TestContext, options: Partial<AppOptions> = {}, build = 'table') {
  const pagesDir = dist(build);
  assert.ok(existsSync(pagesDir), 'Pages absentes : npm run build');
  const server = await serve(t, { pagesDir, headers: { 'Content-Security-Policy': POLICY }, ...options });
  const browser = process.env.WEBKIT ? await webkit.launch()
    : await chromium.launch({ args: ALONE, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }) });
  const errors: string[] = [];
  t.after(() => browser.close());

  /** Chaque écran a son propre contexte, donc son propre stockage. */
  async function open(path: string, setup?: () => void, viewport = { width: 1100, height: 850 }, mobile = false): Promise<Page> {
    const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
    context.setDefaultTimeout(7500);
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (line) => { if (/Content Security Policy/.test(line.text())) errors.push(line.text()); });
    if (setup) await page.addInitScript(setup);
    await page.goto(server.url + path);
    return page;
  }
  const phone = (path: string) => open(path, undefined, { width: 390, height: 844 });
  const shot = async (page: Page, name: string) => {
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
  };
  return { ...server, open, phone, shot, errors };
}

/** Ouvre sa carte d'un appui, la regarde, puis touche « Cacher ». À la distribution, cela confirme la lecture. */
export async function readCard(page: Page, look: () => Promise<unknown> = async () => {}): Promise<void> {
  await page.click('#card');
  await page.waitForSelector('#card-face h2');
  await look();
  await page.click('#card-close');
  assert.equal(await page.innerHTML('#card-face'), '', 'la carte quitte la page');
}

/** Diminue ou augmente un effectif de l'écran de réglages. */
export async function adjust(page: Page, counter: 'expected' | 'wolves', by: number): Promise<void> {
  for (let i = 0; i < Math.abs(by); i++) await page.click(`[data-k=${counter}][data-n="${Math.sign(by)}"]`);
}
