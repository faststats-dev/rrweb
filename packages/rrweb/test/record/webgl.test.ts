import * as path from 'path';
import type { BrowserContext, Page } from 'playwright';
import { vi } from 'vitest';
import type { recordOptions } from '../../src/types';
import {
  listenerHandler,
  eventWithTime,
  EventType,
  IncrementalSource,
  CanvasContext,
} from '@faststats-internal/rrweb-types';
import {
  assertSnapshot,
  launchBrowser,
  stripBase64,
  waitForRAF,
  waitForTimeout,
} from '../utils';
import type { ICanvas } from '@faststats-internal/rrweb-snapshot';

interface ISuite {
  code: string;
  browser: BrowserContext;
  page: Page;
  events: eventWithTime[];
}

interface IWindow extends Window {
  rrweb: {
    record: (
      options: recordOptions<eventWithTime>,
    ) => listenerHandler | undefined;
    addCustomEvent<T>(tag: string, payload: T): void;
  };
  emit: (e: eventWithTime) => undefined;
}

const setup = function (
  this: ISuite,
  content: string,
  canvasSample: 'all' | number = 'all',
): ISuite {
  const ctx = {} as ISuite;

  beforeAll(async () => {
    ctx.browser = await launchBrowser();
  });

  beforeEach(async () => {
    ctx.page = await ctx.browser.newPage();
    await ctx.page.goto('about:blank');
    await ctx.page.setContent(content);
    await ctx.page.addScriptTag({
      path: path.resolve(__dirname, '../../dist/rrweb.umd.cjs'),
    });
    ctx.events = [];
    await ctx.page.exposeFunction('emit', (e: eventWithTime) => {
      if (e.type === EventType.DomContentLoaded || e.type === EventType.Load) {
        return;
      }
      ctx.events.push(e);
    });

    ctx.page.on('console', (msg) => console.log('PAGE LOG:', msg.text()));

    await ctx.page.evaluate((canvasSample) => {
      const { record } = (window as unknown as IWindow).rrweb;
      record({
        recordCanvas: true,
        sampling: {
          canvas: canvasSample,
        },
        emit: (window as unknown as IWindow).emit,
      });
    }, canvasSample);
  });

  afterEach(async () => {
    await ctx.page.close();
  });

  afterAll(async () => {
    await ctx.browser.close();
  });

  return ctx;
};

describe('record webgl', function (this: ISuite) {
  vi.setConfig({ testTimeout: 100_000 });

  const ctx: ISuite = setup.call(
    this,
    `
      <!DOCTYPE html>
      <html>
        <body>
          <canvas id="canvas"></canvas>
        </body>
      </html>
    `,
  );

  it('will record changes to a canvas element', async () => {
    await ctx.page.evaluate(() => {
      const canvas = document.getElementById('canvas') as HTMLCanvasElement;
      const gl = canvas.getContext('webgl')!;

      gl.clear(gl.COLOR_BUFFER_BIT);
    });

    await waitForTimeout(50);

    const lastEvent = ctx.events[ctx.events.length - 1];
    expect(lastEvent).toMatchObject({
      data: {
        source: IncrementalSource.CanvasMutation,
        type: CanvasContext.WebGL,
        commands: [
          {
            args: [16384],
            property: 'clear',
          },
        ],
      },
    });
    await assertSnapshot(ctx.events);
  });

  it('will record changes to a webgl2 canvas element', async () => {
    await ctx.page.evaluate(() => {
      const canvas = document.getElementById('canvas') as HTMLCanvasElement;
      const gl = canvas.getContext('webgl2')!;

      gl.clear(gl.COLOR_BUFFER_BIT);
    });

    await waitForTimeout(50);

    const lastEvent = ctx.events[ctx.events.length - 1];
    expect(lastEvent).toMatchObject({
      data: {
        source: IncrementalSource.CanvasMutation,
        type: CanvasContext.WebGL2,
        commands: [
          {
            args: [16384],
            property: 'clear',
          },
        ],
      },
    });
    await assertSnapshot(ctx.events);
  });

  it('will record changes to a canvas element before the canvas gets added', async () => {
    await ctx.page.evaluate(() => {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl')!;
      const program = gl.createProgram();
      gl.linkProgram(program);
      gl.clear(gl.COLOR_BUFFER_BIT);
      document.body.appendChild(canvas);
    });

    await waitForRAF(ctx.page);

    await assertSnapshot(ctx.events);
  });

  it('will record changes to a canvas element before the canvas gets added (webgl2)', async () => {
    await ctx.page.evaluate(() => {
      return new Promise<void>((resolve) => {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl2')!;
        const program = gl.createProgram();
        gl.linkProgram(program);
        gl.clear(gl.COLOR_BUFFER_BIT);
        setTimeout(() => {
          document.body.appendChild(canvas);
          resolve();
        }, 10);
      });
    });

    // FIXME: this wait deeply couples the test to the implementation
    // When `pendingCanvasMutations` isn't run on requestAnimationFrame,
    // we need to change this
    await waitForRAF(ctx.page);

    await assertSnapshot(ctx.events);
  });

  it('limits the commands it keeps for a canvas that is not in the page', async () => {
    await ctx.page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl')!;
      for (let i = 0; i < 25_000; i++) gl.clear(gl.COLOR_BUFFER_BIT);
      await new Promise((resolve) => setTimeout(resolve, 50));
      document.body.appendChild(canvas);
    });
    await waitForTimeout(100);

    const lengths = ctx.events.flatMap((e) =>
      e.type === EventType.IncrementalSnapshot &&
      e.data.source === IncrementalSource.CanvasMutation &&
      'commands' in e.data
        ? [e.data.commands.length]
        : [],
    );
    expect(lengths).toEqual([5_000]);
  });

  it('only requests frames while there is something to record', async () => {
    const requests = await ctx.page.evaluate(async () => {
      const native = window.requestAnimationFrame;
      const wait = () => new Promise((resolve) => setTimeout(resolve, 100));
      let count = 0;
      window.requestAnimationFrame = (callback) => {
        count++;
        return native.call(window, callback);
      };
      await wait();
      const idle = count;
      const canvas = document.getElementById('canvas') as HTMLCanvasElement;
      const gl = canvas.getContext('webgl')!;
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.clear(gl.COLOR_BUFFER_BIT);
      await wait();
      return [idle, count];
    });
    expect(requests).toEqual([0, 1]);
  });

  it('will record webgl variables', async () => {
    await ctx.page.evaluate(() => {
      const canvas = document.getElementById('canvas') as HTMLCanvasElement;
      const gl = canvas.getContext('webgl')!;
      const program0 = gl.createProgram();
      gl.linkProgram(program0);
      const program1 = gl.createProgram();
      gl.linkProgram(program1);
    });

    await waitForTimeout(50);

    await assertSnapshot(ctx.events);
  });

  it('will record webgl variables in reverse order', async () => {
    await ctx.page.evaluate(() => {
      const canvas = document.getElementById('canvas') as HTMLCanvasElement;
      const gl = canvas.getContext('webgl')!;
      const program0 = gl.createProgram();
      const program1 = gl.createProgram();
      // attach them in reverse order
      gl.linkProgram(program1);
      gl.linkProgram(program0);
    });

    await waitForTimeout(50);

    await assertSnapshot(ctx.events);
  });

  it('only records calls that can change the replay', async () => {
    await ctx.page.evaluate(() => {
      const gl = (
        document.getElementById('canvas') as HTMLCanvasElement
      ).getContext('webgl2')!;
      gl.getError();
      gl.getParameter(gl.VERSION);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, gl.createBuffer());
      gl.bufferData(gl.PIXEL_PACK_BUFFER, 4, gl.STREAM_READ);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    });
    await waitForTimeout(50);

    const commands = ctx.events.flatMap((e) =>
      e.type === EventType.IncrementalSnapshot &&
      e.data.source === IncrementalSource.CanvasMutation &&
      'commands' in e.data
        ? e.data.commands.map(({ property }) => property)
        : [],
    );
    expect(commands).toEqual([
      'createBuffer',
      'bindBuffer',
      'bufferData',
      'readPixels',
    ]);
  });

  it('sets _context on canvas.getContext()', async () => {
    const context = await ctx.page.evaluate(() => {
      const canvas = document.getElementById('canvas') as HTMLCanvasElement;
      canvas.getContext('webgl')!;
      return (canvas as ICanvas).__context;
    });

    expect(context).toBe('webgl');
  });

  it('only sets _context on first canvas.getContext() call', async () => {
    const context = await ctx.page.evaluate(() => {
      const canvas = document.getElementById('canvas') as HTMLCanvasElement;
      canvas.getContext('webgl');
      canvas.getContext('2d'); // returns null
      return (canvas as ICanvas).__context;
    });

    expect(context).toBe('webgl');
  });

  it('should batch events by RAF', async () => {
    await ctx.page.evaluate(() => {
      return new Promise<void>((resolve) => {
        const canvas = document.getElementById('canvas') as HTMLCanvasElement;
        const gl = canvas.getContext('webgl') as WebGLRenderingContext;
        const program = gl.createProgram();
        gl.linkProgram(program);
        requestAnimationFrame(() => {
          const program2 = gl.createProgram();
          gl.linkProgram(program2);
          gl.clear(gl.COLOR_BUFFER_BIT);
          requestAnimationFrame(() => {
            gl.clear(gl.COLOR_BUFFER_BIT);
            resolve();
          });
        });
      });
    });

    await waitForTimeout(50);

    await assertSnapshot(ctx.events);
    expect(ctx.events.length).toEqual(5);
  });

  describe('recordCanvas FPS', function (this: ISuite) {
    vi.setConfig({ testTimeout: 10_000 });

    const maxFPS = 60;

    const ctx: ISuite = setup.call(
      this,
      `
      <!DOCTYPE html>
      <html>
        <body>
          <canvas id="canvas"></canvas>
        </body>
      </html>
    `,
      maxFPS,
    );

    it('should record snapshots', async () => {
      const canvasEvents = () =>
        ctx.events.filter(
          (event) =>
            event.type === EventType.IncrementalSnapshot &&
            event.data.source === IncrementalSource.CanvasMutation,
        );

      await ctx.page.evaluate(() => {
        const canvas = document.getElementById('canvas') as HTMLCanvasElement;
        const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true })!;
        // Set the clear color to darkish green.
        gl.clearColor(0.0, 0.5, 0.0, 1.0);
        // Clear the context with the newly set color. This is
        // the function call that actually does the drawing.
        gl.clear(gl.COLOR_BUFFER_BIT);
      });

      await vi.waitFor(() => expect(canvasEvents()).toHaveLength(1));

      await ctx.page.evaluate(() => {
        const canvas = document.getElementById('canvas') as HTMLCanvasElement;
        const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true })!;
        // Set the clear color to darkish blue.
        gl.clearColor(0.0, 0.0, 0.5, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      });

      await vi.waitFor(() => expect(canvasEvents()).toHaveLength(2));
      // An unchanged canvas should not emit additional frames.
      await waitForTimeout(200);

      await waitForRAF(ctx.page);
      expect(canvasEvents()).toHaveLength(2);

      // should yield a frame for each change at a max of 60fps
      await assertSnapshot(stripBase64(ctx.events));
    });
  });
});
