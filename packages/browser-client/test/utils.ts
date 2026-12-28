import * as fs from 'fs';
import * as http from 'http';
import * as path from 'path';
import { chromium, type BrowserContext, type LaunchOptions } from 'playwright';
import * as url from 'url';

/**
 * Launches Chromium and returns a browser context with a 1920x1080 viewport.
 * Its pages share one session, and closing it closes the browser. Set
 * `HEADED=1` to watch the tests run.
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
    viewport: { width: 1920, height: 1080 },
  });
  const closeContext = context.close.bind(context);
  context.close = async (closeOptions) => {
    await closeContext(closeOptions);
    await browser.close();
  };
  return context;
}

interface IMimeType {
  [key: string]: string;
}

export interface ISuite {
  server: http.Server;
  browser: BrowserContext;
}

export const startServer = (defaultPort = 3031) =>
  new Promise<http.Server>((resolve) => {
    const mimeType: IMimeType = {
      '.html': 'text/html',
      '.js': 'text/javascript',
      '.css': 'text/css',
    };
    const s = http.createServer((req, res) => {
      const parsedUrl = url.parse(req.url!);
      const sanitizePath = path
        .normalize(parsedUrl.pathname!)
        .replace(/^(\.\.[/\\])+/, '');

      let pathname = path.join(__dirname, sanitizePath);
      if (/^\/browser-client.*\.c?js.*/.test(sanitizePath)) {
        pathname = path.join(__dirname, `../dist`, sanitizePath);
      }

      try {
        const data = fs.readFileSync(pathname);
        const ext = path.parse(pathname).ext;
        res.setHeader('Content-type', mimeType[ext] || 'text/plain');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET');
        res.setHeader('Access-Control-Allow-Headers', 'Content-type');
        setTimeout(() => {
          res.end(data);
        }, 100);
      } catch (error) {
        res.end();
      }
    });
    s.listen(defaultPort)
      .on('listening', () => {
        resolve(s);
      })
      .on('error', () => {
        s.listen().on('listening', () => {
          resolve(s);
        });
      });
  });

export function getServerURL(server: http.Server): string {
  const address = server.address();
  if (address && typeof address !== 'string') {
    return `http://localhost:${address.port}`;
  } else {
    return `${address}`;
  }
}

export function replaceLast(str: string, find: string, replace: string) {
  const index = str.lastIndexOf(find);
  if (index === -1) {
    return str;
  }
  return str.substring(0, index) + replace + str.substring(index + find.length);
}
