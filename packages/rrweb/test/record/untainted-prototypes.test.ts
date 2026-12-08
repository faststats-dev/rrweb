/// <reference types="node" />
/**
 * `@rrweb/utils` only falls back to a hidden iframe for a prototype that looks
 * patched. These tests check that an unpatched page needs no iframe, that the
 * querySelector helpers work, and that no iframe is left in the document
 * except the one WebKit needs for MutationObserver.
 *
 * Runs in Chromium, and in WebKit with `bun run test:webkit`.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as url from 'url';
import { chromium, webkit, Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type * as rrwebUtils from '@faststats-internal/rrweb-utils';

type UtilsWindow = Window & { rrwebUtils: typeof rrwebUtils };

const browserType = process.env.BROWSER === 'webkit' ? webkit : chromium;
const __dirname = path.dirname(url.fileURLToPath(import.meta.url));

describe('untainted prototypes', () => {
  vi.setConfig({ testTimeout: 30_000 });

  let browser: Browser;
  let utilsCode: string;
  let rrwebCode: string;

  beforeAll(async () => {
    browser = await browserType.launch();
    utilsCode = fs.readFileSync(
      path.resolve(__dirname, '../../../utils/dist/rrweb-utils.umd.cjs'),
      'utf-8',
    );
    rrwebCode = fs.readFileSync(
      path.resolve(__dirname, '../../dist/rrweb.umd.cjs'),
      'utf-8',
    );
  });

  afterAll(async () => {
    await browser.close();
  });

  async function newPage(setup = ''): Promise<Page> {
    const page = await browser.newPage();
    page.on('pageerror', (err) => {
      throw new Error(`Uncaught page error: ${err.message}`);
    });
    await page.setContent(
      `<!DOCTYPE html><html><body>
        <ul id="list"><li class="item">a</li><li class="item">b</li></ul>
        <script>${setup}</script>
      </body></html>`,
    );
    await page.evaluate(utilsCode);
    return page;
  }

  it('uses the page’s own Element prototype when it is not patched', async () => {
    const page = await newPage();
    const result = await page.evaluate(() => {
      const utils = (window as unknown as UtilsWindow).rrwebUtils;
      return {
        own: utils.getUntaintedPrototype('Element') === Element.prototype,
        iframes: document.querySelectorAll('iframe').length,
      };
    });
    expect(result).toEqual({ own: true, iframes: 0 });
    await page.close();
  });

  it('querySelector helpers return matching elements', async () => {
    const page = await newPage();
    const result = await page.evaluate(() => {
      const utils = (window as unknown as UtilsWindow).rrwebUtils;
      const list = document.querySelector('#list') as Element;
      return {
        first: utils.querySelector(list, '.item')?.textContent,
        count: utils.querySelectorAll(list, '.item').length,
      };
    });
    expect(result).toEqual({ first: 'a', count: 2 });
    await page.close();
  });

  it('falls back to an iframe for a patched Element and removes it', async () => {
    const page = await newPage(`
      const original = Element.prototype.querySelector;
      Element.prototype.querySelector = function (selectors) {
        return original.call(this, selectors);
      };
    `);
    const result = await page.evaluate(() => {
      const utils = (window as unknown as UtilsWindow).rrwebUtils;
      const list = document.querySelector('#list') as Element;
      return {
        own: utils.getUntaintedPrototype('Element') === Element.prototype,
        first: utils.querySelector(list, '.item')?.textContent,
        iframes: document.querySelectorAll('iframe').length,
      };
    });
    expect(result).toEqual({ own: false, first: 'a', iframes: 0 });
    await page.close();
  });

  it('recording an unpatched page leaves no iframe in the document', async () => {
    const page = await newPage();
    const iframes = await page.evaluate(`
      ${rrwebCode};
      const stop = rrweb.record({ emit: () => {} });
      const count = document.querySelectorAll('iframe').length;
      stop();
      count;
    `);
    expect(iframes).toBe(0);
    await page.close();
  });
});
