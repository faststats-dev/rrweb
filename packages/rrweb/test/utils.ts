import {
  NodeType,
  EventType,
  IncrementalSource,
  eventWithTime,
  eventWithoutTime,
  MouseInteractions,
  Optional,
  mouseInteractionData,
  pluginEvent,
} from '@faststats-internal/rrweb-types';
import type { recordOptions } from '../src/types';
import {
  chromium,
  type BrowserContext,
  type CDPSession,
  type Frame,
  type LaunchOptions,
  type Page,
  type Route,
} from 'playwright';
import { format } from 'oxfmt';
import * as path from 'path';
import * as http from 'http';
import * as url from 'url';
import * as fs from 'fs';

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
      // Render in light mode whatever the OS theme, so screenshots match.
      '--blink-settings=preferredColorScheme=1',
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
  serverURL: string;
  code: string;
  browser: BrowserContext;
  page: Page;
  events: eventWithTime[];
}

export const startServer = (defaultPort = 3030) =>
  new Promise<http.Server>((resolve) => {
    const mimeType: IMimeType = {
      '.html': 'text/html',
      '.js': 'text/javascript',
      '.css': 'text/css',
      '.webm': 'video/webm',
    };
    const s = http.createServer((req, res) => {
      const parsedUrl = url.parse(req.url!);
      const sanitizePath = path
        .normalize(parsedUrl.pathname!)
        .replace(/^(\.\.[/\\])+/, '');

      let pathname = path.join(__dirname, sanitizePath);
      if (/^\/rrweb.*\.c?js.*/.test(sanitizePath)) {
        pathname = path.join(__dirname, `../dist`, sanitizePath);
      }

      try {
        const data = fs.readFileSync(pathname);
        const ext = path.parse(pathname).ext;
        res.setHeader('Content-type', mimeType[ext] || 'text/plain');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET');
        res.setHeader('Access-Control-Allow-Headers', 'Content-type');
        if (ext === '.webm') res.setHeader('Accept-Ranges', 'bytes');
        setTimeout(() => {
          res.end(data);
          // mock delay
        }, 100);
      } catch (error) {
        res.end();
      }
    });
    s.listen(defaultPort)
      .on('listening', () => {
        resolve(s);
      })
      .on('error', (e) => {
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

/**
 * The browser may cast random mouse move which make our tests flaky.
 * So we only do snapshot test with filtered events.
 * Also remove timestamp from event.
 * @param snapshots incrementalSnapshotEvent[]
 */
export function stringifySnapshots(snapshots: eventWithTime[]): string {
  return JSON.stringify(
    snapshots
      .filter((s) => {
        if (
          // mouse move or viewport resize can happen on accidental user interference
          // so we ignore them
          (s.type === EventType.IncrementalSnapshot &&
            (s.data.source === IncrementalSource.MouseMove ||
              s.data.source === IncrementalSource.ViewportResize)) ||
          // ignore '[vite] connected' messages from vite
          (s.type === EventType.Plugin &&
            s.data.plugin === 'rrweb/console@1' &&
            (s.data.payload as { payload: string[] })?.payload?.find((msg) =>
              msg.includes('[vite] connected'),
            ))
        ) {
          return false;
        }
        return true;
      })
      .map((s) => {
        if (s.type === EventType.Meta) {
          s.data.href = 'about:blank';
        }
        // FIXME: travis coordinates seems different with my laptop
        const coordinatesReg =
          /(bottom|top|left|right|width|height): \d+(\.\d+)?px/g;
        if (
          s.type === EventType.IncrementalSnapshot &&
          s.data.source === IncrementalSource.MouseInteraction
        ) {
          delete (s.data as Optional<mouseInteractionData, 'x'>).x;
          delete (s.data as Optional<mouseInteractionData, 'y'>).y;
        }
        if (
          s.type === EventType.IncrementalSnapshot &&
          s.data.source === IncrementalSource.Mutation
        ) {
          s.data.attributes.forEach((a) => {
            if ('style' in a.attributes && a.attributes.style) {
              if (typeof a.attributes.style === 'object') {
                for (const [k, v] of Object.entries(a.attributes.style)) {
                  if (Array.isArray(v)) {
                    if (coordinatesReg.test(k + ': ' + v[0])) {
                      // TODO: could round the number here instead depending on what's coming out of various test envs
                      a.attributes.style[k] = ['Npx', v[1]];
                    }
                  } else if (typeof v === 'string') {
                    if (coordinatesReg.test(k + ': ' + v)) {
                      a.attributes.style[k] = 'Npx';
                    }
                  }
                  coordinatesReg.lastIndex = 0; // wow, a real wart in ECMAScript
                }
              } else if (coordinatesReg.test(a.attributes.style)) {
                a.attributes.style = a.attributes.style.replace(
                  coordinatesReg,
                  '$1: Npx',
                );
              }
            }

            // strip blob:urls as they are different every time
            stripBlobURLsFromAttributes(a);
          });
          s.data.adds.forEach((add) => {
            if (add.node.type === NodeType.Element) {
              if (
                'style' in add.node.attributes &&
                typeof add.node.attributes.style === 'string' &&
                coordinatesReg.test(add.node.attributes.style)
              ) {
                add.node.attributes.style = add.node.attributes.style.replace(
                  coordinatesReg,
                  '$1: Npx',
                );
              }
              coordinatesReg.lastIndex = 0; // wow, a real wart in ECMAScript

              // strip blob:urls as they are different every time
              stripBlobURLsFromAttributes(add.node);

              // strip rr_dataURL as they are not consistent
              if (
                'rr_dataURL' in add.node.attributes &&
                add.node.attributes.rr_dataURL &&
                typeof add.node.attributes.rr_dataURL === 'string'
              ) {
                add.node.attributes.rr_dataURL =
                  add.node.attributes.rr_dataURL.replace(/,.+$/, ',...');
              }
            }
          });
        } else if (
          s.type === EventType.IncrementalSnapshot &&
          s.data.source === IncrementalSource.MediaInteraction
        ) {
          // round the currentTime to 1 decimal place
          if (s.data.currentTime) {
            s.data.currentTime = Math.round(s.data.currentTime * 10) / 10;
          }
        } else if (
          s.type === EventType.Plugin &&
          s.data.plugin === 'rrweb/console@1'
        ) {
          const pluginPayload = (
            s as pluginEvent<{
              trace: string[];
              payload: string[];
            }>
          ).data.payload;

          if (pluginPayload?.trace.length) {
            pluginPayload.trace = pluginPayload.trace.filter(
              (frame) => !PLAYWRIGHT_FRAME.test(frame),
            );
          }
          if (pluginPayload?.payload.length) {
            pluginPayload.payload = pluginPayload.payload.map(
              stripPlaywrightFrames,
            );
          }
        }
        delete (s as Optional<eventWithTime, 'timestamp'>).timestamp;
        return s;
      }),
    null,
    2,
  ).replace(
    // servers might get run on a random port,
    // so we need to normalize the port number
    /http:\/\/localhost:\d+/g,
    'http://localhost:3030',
  );
}

/**
 * Playwright runs injected code from its own utility script. Drop those stack
 * frames, which change with the Playwright version, from recorded traces.
 */
const PLAYWRIGHT_FRAME = /UtilityScript|addScriptContent/;
function stripPlaywrightFrames(text: string): string {
  // Stacks inside payloads are JSON strings, with escaped line breaks.
  return text
    .split('\\n')
    .filter((line) => !PLAYWRIGHT_FRAME.test(line))
    .join('\\n');
}

function stripBlobURLsFromAttributes(node: {
  attributes: {
    [key: string]: any;
  };
}) {
  for (const attr in node.attributes) {
    if (
      typeof node.attributes[attr] === 'string' &&
      node.attributes[attr].startsWith('blob:')
    ) {
      node.attributes[attr] = node.attributes[attr]
        .replace(/[\w-]+$/, '...')
        .replace(/:[0-9]+\//, ':xxxx/');
    }
  }
}

async function stringifyDomSnapshot(mhtml: string): Promise<string> {
  const { Parser } = require('fast-mhtml');
  const resources: string[] = [];
  const p = new Parser({
    rewriteFn: (filename: string): string => {
      const index = resources.indexOf(filename);
      const prefix = /^\w+/.exec(filename);
      if (index !== -1) {
        return `file-${prefix}-${index}`;
      } else {
        return `file-${prefix}-${resources.push(filename) - 1}`;
      }
    },
  });
  const result = p
    .parse(mhtml) // parse file
    .rewrite() // rewrite all links
    .spit(); // return all contents

  const newResult: { filename: string; content: string }[] = await Promise.all(
    result.map(async (asset: { filename: string; content: string }) => {
      const { filename, content } = asset;
      if (!filename.includes('frame')) return { filename, content };
      const { code, errors } = await format('snapshot.html', content);
      if (errors.length) {
        throw new Error(
          `oxfmt failed to format ${filename}: ${errors[0].message}`,
        );
      }
      return { filename, content: code };
    }),
  );
  return newResult.map((asset) => Object.values(asset).join('\n')).join('\n\n');
}

export async function assertSnapshot(
  snapshotsOrPage: eventWithTime[] | Page,
  useOwnFile: boolean | string = false,
) {
  let snapshots: eventWithTime[];
  if (!Array.isArray(snapshotsOrPage)) {
    // make sure page has finished executing js
    await waitForRAF(snapshotsOrPage);
    await snapshotsOrPage.waitForFunction(
      'window.snapshots && window.snapshots.length > 0',
    );

    snapshots = (await snapshotsOrPage.evaluate(
      'window.snapshots',
    )) as eventWithTime[];
  } else {
    snapshots = snapshotsOrPage;
  }

  expect(snapshots).toBeDefined();

  if (useOwnFile) {
    // e.g. testPath '.../mutation.test.ts', currentTestName 'mutation > add elements at once'
    const { testPath, currentTestName } = expect.getState();
    const file = testPath!.split('/').pop()!.replace('.test.ts', '');
    if (typeof useOwnFile !== 'string') {
      useOwnFile = currentTestName!;
    }
    useOwnFile = useOwnFile.replace(/ > /g, '.').replace(/\s/g, '-');

    const fname = `./__${file}.snapshots__/${useOwnFile}.json`;
    await expect(stringifySnapshots(snapshots)).toMatchFileSnapshot(fname);
  } else {
    expect(stringifySnapshots(snapshots)).toMatchSnapshot();
  }
}

export function replaceLast(str: string, find: string, replace: string) {
  const index = str.lastIndexOf(find);
  if (index === -1) {
    return str;
  }
  return str.substring(0, index) + replace + str.substring(index + find.length);
}

export async function assertDomSnapshot(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const { data } = await cdp.send('Page.captureSnapshot', {
    format: 'mhtml',
  });

  expect(await stringifyDomSnapshot(data)).toMatchSnapshot();
}

export function stripBase64(events: eventWithTime[]) {
  const base64Strings: string[] = [];
  function walk<T>(obj: T): T {
    if (!obj || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map((e) => walk(e)) as unknown as T;
    const newObj: Partial<T> = {};
    for (const prop in obj) {
      const value = obj[prop];
      if (prop === 'base64' && typeof value === 'string') {
        let index = base64Strings.indexOf(value);
        if (index === -1) {
          index = base64Strings.push(value) - 1;
        }
        (newObj as any)[prop] = `base64-${index}`;
      } else {
        (newObj as any)[prop] = walk(value);
      }
    }
    return newObj as T;
  }

  return events.map((evt) => {
    if (
      evt.type === EventType.IncrementalSnapshot &&
      evt.data.source === IncrementalSource.CanvasMutation
    ) {
      const newData = walk(evt.data);
      return { ...evt, data: newData };
    }
    return evt;
  });
}

const now = Date.now();
export const sampleEvents: eventWithTime[] = [
  {
    type: EventType.DomContentLoaded,
    data: {},
    timestamp: now,
  },
  {
    type: EventType.Load,
    data: {},
    timestamp: now + 1000,
  },
  {
    type: EventType.Meta,
    data: {
      href: 'http://localhost',
      width: 1000,
      height: 800,
    },
    timestamp: now + 1000,
  },
  {
    type: EventType.FullSnapshot,
    data: {
      node: {
        type: 0,
        childNodes: [
          {
            type: 2,
            tagName: 'html',
            attributes: {},
            childNodes: [
              {
                type: 2,
                tagName: 'head',
                attributes: {},
                childNodes: [],
                id: 3,
              },
              {
                type: 2,
                tagName: 'body',
                attributes: {},
                childNodes: [],
                id: 4,
              },
            ],
            id: 2,
          },
        ],
        id: 1,
      },
      initialOffset: {
        top: 0,
        left: 0,
      },
    },
    timestamp: now + 1000,
  },
  {
    type: EventType.IncrementalSnapshot,
    data: {
      source: IncrementalSource.MouseInteraction,
      type: MouseInteractions.Click,
      id: 1,
      x: 0,
      y: 0,
    },
    timestamp: now + 2000,
  },
  {
    type: EventType.IncrementalSnapshot,
    data: {
      source: IncrementalSource.MouseInteraction,
      type: MouseInteractions.Click,
      id: 1,
      x: 0,
      y: 0,
    },
    timestamp: now + 3000,
  },
  {
    type: EventType.IncrementalSnapshot,
    data: {
      source: IncrementalSource.MouseInteraction,
      type: MouseInteractions.Click,
      id: 1,
      x: 0,
      y: 0,
    },
    timestamp: now + 4000,
  },
];

export const sampleStyleSheetRemoveEvents: eventWithTime[] = [
  {
    type: EventType.DomContentLoaded,
    data: {},
    timestamp: now,
  },
  {
    type: EventType.Load,
    data: {},
    timestamp: now + 1000,
  },
  {
    type: EventType.Meta,
    data: {
      href: 'http://localhost',
      width: 1000,
      height: 800,
    },
    timestamp: now + 1000,
  },
  {
    type: EventType.FullSnapshot,
    data: {
      node: {
        type: 0,
        childNodes: [
          {
            type: 2,
            tagName: 'html',
            attributes: {},
            childNodes: [
              {
                type: 2,
                tagName: 'head',
                attributes: {},
                childNodes: [
                  {
                    type: 2,
                    tagName: 'style',
                    attributes: {
                      'data-jss': '',
                      'data-meta': 'OverlayDrawer',
                      _cssText:
                        '.OverlayDrawer-modal-187 { }.OverlayDrawer-paper-188 { width: 100%; }@media (min-width: 48em) {\n  .OverlayDrawer-paper-188 { width: 38rem; }\n}@media (min-width: 48em) {\n}@media (min-width: 48em) {\n}',
                    },
                    childNodes: [
                      {
                        type: 3,
                        textContent: '\n',
                        isStyle: true,
                        id: 5,
                      },
                    ],
                    id: 4,
                  },
                ],
                id: 3,
              },
              {
                type: 2,
                tagName: 'body',
                attributes: {},
                childNodes: [],
                id: 6,
              },
            ],
            id: 2,
          },
        ],
        id: 1,
      },
      initialOffset: {
        top: 0,
        left: 0,
      },
    },
    timestamp: now + 1000,
  },
  {
    type: EventType.IncrementalSnapshot,
    data: {
      source: IncrementalSource.Mutation,
      texts: [],
      attributes: [],
      removes: [
        {
          parentId: 3,
          id: 4,
        },
      ],
      adds: [],
    },
    timestamp: now + 2000,
  },
];

export const sampleRemoteStyleSheetEvents: eventWithTime[] = [
  {
    type: EventType.DomContentLoaded,
    data: {},
    timestamp: now,
  },
  {
    type: EventType.Load,
    data: {},
    timestamp: now + 1000,
  },
  {
    type: EventType.Meta,
    data: {
      href: 'http://localhost',
      width: 1000,
      height: 800,
    },
    timestamp: now + 1000,
  },
  {
    type: EventType.FullSnapshot,
    data: {
      node: {
        type: 0,
        childNodes: [
          {
            type: 2,
            tagName: 'html',
            attributes: {},
            childNodes: [
              {
                type: 2,
                tagName: 'head',
                attributes: {},
                childNodes: [
                  {
                    type: 2,
                    tagName: 'link',
                    attributes: {
                      rel: 'stylesheet',
                      href: '',
                    },
                    childNodes: [],
                    id: 4,
                  },
                ],
                id: 3,
              },
              {
                type: 2,
                tagName: 'body',
                attributes: {},
                childNodes: [],
                id: 6,
              },
            ],
            id: 2,
          },
        ],
        id: 1,
      },
      initialOffset: {
        top: 0,
        left: 0,
      },
    },
    timestamp: now + 1000,
  },
  {
    type: EventType.IncrementalSnapshot,
    data: {
      source: IncrementalSource.Mutation,
      texts: [],
      attributes: [
        {
          id: 4,
          attributes: {
            href: null,
            rel: null,
            _cssText:
              '.OverlayDrawer-modal-187 { }.OverlayDrawer-paper-188 { width: 100%; }@media (min-width: 48em) {\n  .OverlayDrawer-paper-188 { width: 38rem; }\n}@media (min-width: 48em) {\n}@media (min-width: 48em) {\n}',
          },
        },
      ],
      removes: [],
      adds: [],
    },
    timestamp: now + 2000,
  },
];

export const polyfillWebGLGlobals = () => {
  // polyfill as jsdom does not have support for these classes
  // consider replacing with https://www.npmjs.com/package/canvas
  class WebGLActiveInfo {
    constructor() {
      /* empty */
    }
  }

  global.WebGLActiveInfo = WebGLActiveInfo as any;
  class WebGLBuffer {
    constructor() {
      /* empty */
    }
  }

  global.WebGLBuffer = WebGLBuffer;
  class WebGLFramebuffer {
    constructor() {
      /* empty */
    }
  }

  global.WebGLFramebuffer = WebGLFramebuffer;
  class WebGLProgram {
    constructor() {
      /* empty */
    }
  }

  global.WebGLProgram = WebGLProgram;
  class WebGLRenderbuffer {
    constructor() {
      /* empty */
    }
  }

  global.WebGLRenderbuffer = WebGLRenderbuffer;
  class WebGLShader {
    constructor() {
      /* empty */
    }
  }

  global.WebGLShader = WebGLShader;
  class WebGLShaderPrecisionFormat {
    constructor() {
      /* empty */
    }
  }

  global.WebGLShaderPrecisionFormat = WebGLShaderPrecisionFormat as any;
  class WebGLTexture {
    constructor() {
      /* empty */
    }
  }

  global.WebGLTexture = WebGLTexture;
  class WebGLUniformLocation {
    constructor() {
      /* empty */
    }
  }

  global.WebGLUniformLocation = WebGLUniformLocation;
  class WebGLVertexArrayObject {
    constructor() {
      /* empty */
    }
  }

  global.WebGLVertexArrayObject = WebGLVertexArrayObject;

  class ImageData {
    public data: Uint8ClampedArray;
    public width: number;
    public height: number;
    constructor(data: Uint8ClampedArray, width: number, height: number) {
      this.data = data;
      this.width = width;
      this.height = height;
    }
  }

  global.ImageData = ImageData as any;

  class WebGL2RenderingContext {
    constructor() {
      /* empty */
    }
  }
  global.WebGL2RenderingContext = WebGL2RenderingContext as any;
};

interface PageOrFrameWithEvaluate {
  evaluate<T>(pageFunction: () => T | Promise<T>): Promise<T>;
}

/**
 * Waits in Node for the given number of milliseconds.
 */
export function waitForTimeout(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const cdpSessions = new WeakMap<Page, Promise<CDPSession>>();
const UNSERIALIZABLE_RESULT =
  /Object reference chain is too long|Object couldn't be returned by value/;

/**
 * Runs `code` in the page as a classic script, like a `<script>` tag, and
 * returns the value of its last expression (awaited if it is a promise), or
 * `undefined` if that value cannot be serialized.
 * Unlike `page.evaluate`, which runs code inside a function, the script's
 * top-level `let`, `const` and `class` declarations stay defined for the
 * scripts run after it.
 */
export async function evaluateScript<T = unknown>(
  page: Page,
  code: string,
): Promise<T> {
  let session = cdpSessions.get(page);
  if (!session) {
    session = page.context().newCDPSession(page);
    cdpSessions.set(page, session);
  }
  let response;
  try {
    response = await (
      await session
    ).send('Runtime.evaluate', {
      expression: code,
      returnByValue: true,
      awaitPromise: true,
    });
  } catch (error) {
    // The script ran, but its result (a DOM node, a Replayer…) cannot be
    // serialized. Callers only use serializable results.
    if (UNSERIALIZABLE_RESULT.test((error as Error).message)) {
      return undefined as T;
    }
    throw error;
  }
  const { result, exceptionDetails } = response;
  if (exceptionDetails) {
    throw new Error(
      exceptionDetails.exception?.description ?? exceptionDetails.text,
    );
  }
  return result.value as T;
}

export async function waitForRAF(pageOrFrame: PageOrFrameWithEvaluate) {
  return await pageOrFrame.evaluate(() => {
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(resolve);
      });
    });
  });
}

export async function waitForIFrameLoad(
  page: Frame | Page,
  iframeSelector: string,
  timeout = 10000,
): Promise<Frame> {
  const el = await page.waitForSelector(iframeSelector, { state: 'attached' });
  if (!el)
    throw new Error('Waiting for iframe load has timed out - no element found');

  let frame = await el.contentFrame();
  if (frame && frame.isDetached()) {
    throw new Error(
      'Waiting for iframe load has timed out - frame is detached',
    );
  }
  if (frame && frame.url() !== '') {
    return frame;
  }

  await page.$eval(
    iframeSelector,
    (el, timeout) => {
      const p = new Promise((resolve, reject) => {
        (el as HTMLIFrameElement).onload = () => {
          resolve(el);
        };
        setTimeout(() => {
          reject(
            new Error(
              'Waiting for iframe load has timed out - onload not fired',
            ),
          );
        }, timeout);
      });
      return p;
    },
    timeout,
  );

  frame = await el.contentFrame();
  if (!frame)
    throw new Error('Waiting for iframe load has timed out - no frame found');
  return frame;
}

export function generateRecordSnippet(options: recordOptions<eventWithTime>) {
  return `
  rrweb.record({
    emit: event => {
      if (!window.snapshots) window.snapshots = [];
      window.snapshots.push(event);
    },
    ignoreSelector: ${JSON.stringify(options.ignoreSelector)},
    maskTextSelector: ${JSON.stringify(options.maskTextSelector)},
    maskAllInputs: ${options.maskAllInputs},
    maskInputOptions: ${JSON.stringify(options.maskAllInputs)},
    userTriggeredOnInput: ${options.userTriggeredOnInput},
    maskTextClass: ${options.maskTextClass},
    maskTextFn: ${options.maskTextFn},
    maskInputFn: ${options.maskInputFn},
    recordCanvas: ${options.recordCanvas},
    recordAfter: '${options.recordAfter || 'load'}',
    inlineImages: ${options.inlineImages},
    plugins: ${options.plugins}
  });
  `;
}

/**
 * Resolves with the first frame of the page that matches, waiting for one to
 * navigate if none does yet.
 */
export async function waitForFrame(
  page: Page,
  predicate: (frame: Frame) => boolean,
): Promise<Frame> {
  return (
    page.frames().find(predicate) ??
    (await page.waitForEvent('framenavigated', { predicate }))
  );
}

export async function hideMouseAnimation(p: Page): Promise<void> {
  await p.addStyleTag({
    content: `.replayer-mouse-tail{display: none !important;}
                html, body { margin: 0; padding: 0; }
                iframe { border: none; }`,
  });
}

/** Navigates to `url` without loading it, serving an empty page instead. */
export const fakeGoto = async (p: Page, url: string) => {
  const respond = (route: Route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: ' ', // non-empty string or page will load indefinitely
    });
  await p.route('**/*', respond);
  await p.goto(url);
  await p.unroute('**/*', respond);
};
