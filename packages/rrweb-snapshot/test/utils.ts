import { chromium, type LaunchOptions, type Page } from 'playwright';
import * as http from 'http';

/**
 * Launches Chromium and returns a browser context with Puppeteer's old default
 * 800x600 viewport, which the snapshots were recorded with. Its pages share one
 * session, and closing it closes the browser. Set `HEADED=1` to watch the
 * tests run.
 */
export async function launchBrowser(options: LaunchOptions = {}) {
  const browser = await chromium.launch({
    // Chromium's new headless mode, the same browser as headed runs, rather
    // than the separate headless shell.
    channel: 'chromium',
    headless: !process.env.HEADED,
    ...options,
    args: [
      // Tests load pages from local servers into about:blank pages, which Chrome's
      // Local Network Access checks would otherwise block.
      '--disable-features=LocalNetworkAccessChecks',
      ...(options.args ?? []),
    ],
  });
  const context = await browser.newContext({
    viewport: { width: 800, height: 600 },
  });
  const closeContext = context.close.bind(context);
  context.close = async (closeOptions) => {
    await closeContext(closeOptions);
    await browser.close();
  };
  return context;
}

export async function waitForRAF(page: Page) {
  return await page.evaluate(() => {
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(resolve);
      });
    });
  });
}

export function getServerURL(server: http.Server): string {
  const address = server.address();
  if (address && typeof address !== 'string') {
    return `http://localhost:${address.port}`;
  } else {
    return `${address}`;
  }
}
