import type { ICanvas, IdMirror } from '@faststats-internal/rrweb-snapshot';
import type {
  blockClass,
  canvasManagerMutationCallback,
  canvasMutationCallback,
  canvasMutationWithType,
  IWindow,
  listenerHandler,
  DataURLOptions,
} from '@faststats-internal/rrweb-types';
import { isBlocked } from '../../../utils';
import { CanvasContext } from '@faststats-internal/rrweb-types';
import initCanvasContextObserver from './canvas';
import initCanvasMutationObserver from './context';
import ImageBitmapDataURLWorker from '../../workers/image-bitmap-data-url-worker?worker&inline';
import type { ImageBitmapDataURLRequestWorker } from '../../workers/image-bitmap-data-url-worker';

/**
 * How many commands to keep for a canvas that is not in the page. More than
 * this is likely a buffer that never gets added. The snapshot of a 2D canvas
 * has its image, so only its settings and WebGL canvases miss anything.
 */
const MAX_DETACHED_COMMANDS = 10_000;

export type CanvasManager = ReturnType<typeof createCanvasManager>;

export function createCanvasManager({
  recordCanvas,
  mutationCb,
  win,
  blockClass,
  blockSelector,
  mirror,
  sampling = 'all',
  dataURLOptions,
}: {
  recordCanvas: boolean;
  mutationCb: canvasMutationCallback;
  win: IWindow;
  blockClass: blockClass;
  blockSelector: string | null;
  mirror: IdMirror;
  sampling?: 'all' | number;
  dataURLOptions: DataURLOptions;
}) {
  // Weak, so that the page can drop canvases that it never adds.
  const pendingMutations = new WeakMap<
    HTMLCanvasElement,
    canvasMutationWithType[]
  >();
  /** Canvases to look at in the next flush. */
  const changedCanvases = new Set<HTMLCanvasElement>();
  let flushScheduled = false;
  let frozen = false;
  let locked = false;

  const scheduleFlush = () => {
    if (flushScheduled || !changedCanvases.size) return;
    flushScheduled = true;
    requestAnimationFrame(flush);
  };

  /** Also called when a canvas gets an id, to send what was drawn before. */
  const markChanged = (canvas: HTMLCanvasElement) => {
    changedCanvases.add(canvas);
    scheduleFlush();
  };

  const flush = () => {
    flushScheduled = false;
    // unfreezing and unlocking schedule it again
    if (frozen || locked) return;
    const canvases = Array.from(changedCanvases);
    changedCanvases.clear();
    for (const canvas of canvases) {
      const id = mirror.getId(canvas);
      const mutations = pendingMutations.get(canvas);
      if (!mutations || id === -1) continue;
      pendingMutations.delete(canvas);
      mutationCb({
        id,
        type: mutations[0].type,
        // eslint-disable-next-line no-unused-vars -- drop `type` from each value
        commands: mutations.map(({ type: _type, ...rest }) => rest),
      });
    }
  };

  const processMutation: canvasManagerMutationCallback = (target, mutation) => {
    let mutations = pendingMutations.get(target);
    if (
      !mutations ||
      (mutations.length >= MAX_DETACHED_COMMANDS && mirror.getId(target) === -1)
    ) {
      mutations = [];
      pendingMutations.set(target, mutations);
    }
    mutations.push(mutation);
    markChanged(target);
  };

  const observeFrames = (fps: number): listenerHandler => {
    const canvasContextReset = initCanvasContextObserver(
      win,
      blockClass,
      blockSelector,
      true,
    );
    const snapshotsInProgress = new Set<number>();
    const worker =
      new ImageBitmapDataURLWorker() as ImageBitmapDataURLRequestWorker;
    worker.onmessage = (e) => {
      const { id } = e.data;
      snapshotsInProgress.delete(id);

      if (!('base64' in e.data)) return;

      const { base64, type, width, height } = e.data;
      mutationCb({
        id,
        type: CanvasContext['2D'],
        commands: [
          {
            property: 'clearRect', // wipe canvas
            args: [0, 0, width, height],
          },
          {
            property: 'drawImage', // draws (semi-transparent) image
            args: [
              {
                rr_type: 'ImageBitmap',
                args: [
                  {
                    rr_type: 'Blob',
                    data: [{ rr_type: 'ArrayBuffer', base64 }],
                    type,
                  },
                ],
              },
              0,
              0,
            ],
          },
        ],
      });
    };

    const timeBetweenSnapshots = 1000 / fps;
    let lastSnapshotTime = 0;
    let rafId: number;

    const takeCanvasSnapshots = (timestamp: DOMHighResTimeStamp) => {
      rafId = requestAnimationFrame(takeCanvasSnapshots);
      if (
        lastSnapshotTime &&
        timestamp - lastSnapshotTime < timeBetweenSnapshots
      )
        return;
      lastSnapshotTime = timestamp;

      win.document
        .querySelectorAll('canvas')
        // eslint-disable-next-line @typescript-eslint/no-misused-promises
        .forEach(async (canvas: HTMLCanvasElement) => {
          if (isBlocked(canvas, blockClass, blockSelector, true)) return;
          const id = mirror.getId(canvas);
          if (snapshotsInProgress.has(id)) return;

          // The browser throws if the canvas is 0 in size
          // Uncaught (in promise) DOMException: Failed to execute 'createImageBitmap' on 'Window': The source image width is 0.
          // Assuming the same happens with height
          if (canvas.width === 0 || canvas.height === 0) return;

          snapshotsInProgress.add(id);
          if (['webgl', 'webgl2'].includes((canvas as ICanvas).__context)) {
            // if the canvas hasn't been modified recently,
            // its contents won't be in memory and `createImageBitmap`
            // will return a transparent imageBitmap

            const context = canvas.getContext((canvas as ICanvas).__context) as
              | WebGLRenderingContext
              | WebGL2RenderingContext
              | null;
            if (
              context?.getContextAttributes()?.preserveDrawingBuffer === false
            ) {
              // Hack to load canvas back into memory so `createImageBitmap` can grab it's contents.
              // Context: https://twitter.com/Juice10/status/1499775271758704643
              // Preferably we set `preserveDrawingBuffer` to true, but that's not always possible,
              // especially when canvas is loaded before rrweb.
              // This hack can wipe the background color of the canvas in the (unlikely) event that
              // the canvas background was changed but clear was not called directly afterwards.
              // Example of this hack having negative side effect: https://visgl.github.io/react-map-gl/examples/layers
              context.clear(context.COLOR_BUFFER_BIT);
            }
          }
          const bitmap = await createImageBitmap(canvas);
          worker.postMessage(
            {
              id,
              bitmap,
              width: canvas.width,
              height: canvas.height,
              dataURLOptions,
            },
            [bitmap],
          );
        });
    };

    rafId = requestAnimationFrame(takeCanvasSnapshots);

    return () => {
      canvasContextReset();
      cancelAnimationFrame(rafId);
    };
  };

  const observeCalls = (): listenerHandler => {
    const canvasContextReset = initCanvasContextObserver(
      win,
      blockClass,
      blockSelector,
      false,
    );
    const canvasMutationReset = initCanvasMutationObserver(
      processMutation,
      win,
      blockClass,
      blockSelector,
    );

    return () => {
      canvasContextReset();
      canvasMutationReset();
    };
  };

  let stopObserving: listenerHandler | undefined;
  if (recordCanvas)
    stopObserving =
      sampling === 'all' ? observeCalls() : observeFrames(sampling);

  return {
    markChanged,
    reset() {
      locked = true; // for good, so nothing is sent anymore
      stopObserving?.();
    },
    freeze() {
      frozen = true;
    },
    unfreeze() {
      frozen = false;
      scheduleFlush();
    },
    lock() {
      locked = true;
    },
    unlock() {
      locked = false;
      scheduleFlush();
    },
  };
}
