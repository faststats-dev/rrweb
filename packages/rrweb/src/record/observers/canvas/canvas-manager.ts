import type { ICanvas, Mirror } from '@faststats-internal/rrweb-snapshot';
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
import initCanvas2DMutationObserver from './2d';
import initCanvasContextObserver from './canvas';
import initCanvasWebGLMutationObserver from './webgl';
import ImageBitmapDataURLWorker from '../../workers/image-bitmap-data-url-worker?worker&inline';
import type { ImageBitmapDataURLRequestWorker } from '../../workers/image-bitmap-data-url-worker';

type pendingCanvasMutationsMap = Map<
  HTMLCanvasElement,
  canvasMutationWithType[]
>;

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
  mirror: Mirror;
  sampling?: 'all' | number;
  dataURLOptions: DataURLOptions;
}) {
  const pendingCanvasMutations: pendingCanvasMutationsMap = new Map();
  let resetObservers: listenerHandler | undefined;
  let frozen = false;
  let locked = false;

  const processMutation: canvasManagerMutationCallback = (target, mutation) => {
    if (!pendingCanvasMutations.has(target)) {
      pendingCanvasMutations.set(target, []);
    }

    pendingCanvasMutations.get(target)!.push(mutation);
  };

  const flushPendingCanvasMutationFor = (
    canvas: HTMLCanvasElement,
    id: number,
  ) => {
    if (frozen || locked) {
      return;
    }

    const valuesWithType = pendingCanvasMutations.get(canvas);
    if (!valuesWithType || id === -1) return;

    const values = valuesWithType.map((value) => {
      // eslint-disable-next-line no-unused-vars -- drop `type` from each value
      const { type: _type, ...rest } = value;
      return rest;
    });
    const { type } = valuesWithType[0];

    mutationCb({ id, type, commands: values });

    pendingCanvasMutations.delete(canvas);
  };

  const initCanvasFPSObserver = (fps: number) => {
    const canvasContextReset = initCanvasContextObserver(
      win,
      blockClass,
      blockSelector,
      true,
    );
    const snapshotInProgressMap: Map<number, boolean> = new Map();
    const worker =
      new ImageBitmapDataURLWorker() as ImageBitmapDataURLRequestWorker;
    worker.onmessage = (e) => {
      const { id } = e.data;
      snapshotInProgressMap.set(id, false);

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
      if (
        lastSnapshotTime &&
        timestamp - lastSnapshotTime < timeBetweenSnapshots
      ) {
        rafId = requestAnimationFrame(takeCanvasSnapshots);
        return;
      }
      lastSnapshotTime = timestamp;

      win.document
        .querySelectorAll('canvas')
        // eslint-disable-next-line @typescript-eslint/no-misused-promises
        .forEach(async (canvas: HTMLCanvasElement) => {
          if (isBlocked(canvas, blockClass, blockSelector, true)) return;
          const id = mirror.getId(canvas);
          if (snapshotInProgressMap.get(id)) return;

          // The browser throws if the canvas is 0 in size
          // Uncaught (in promise) DOMException: Failed to execute 'createImageBitmap' on 'Window': The source image width is 0.
          // Assuming the same happens with height
          if (canvas.width === 0 || canvas.height === 0) return;

          snapshotInProgressMap.set(id, true);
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
      rafId = requestAnimationFrame(takeCanvasSnapshots);
    };

    rafId = requestAnimationFrame(takeCanvasSnapshots);

    resetObservers = () => {
      canvasContextReset();
      cancelAnimationFrame(rafId);
    };
  };

  const initCanvasMutationObserver = () => {
    let rafId = 0;
    const flush = () => {
      pendingCanvasMutations.forEach((_values, canvas) => {
        flushPendingCanvasMutationFor(canvas, mirror.getId(canvas));
      });
      rafId = requestAnimationFrame(flush);
    };
    rafId = requestAnimationFrame(flush);

    const canvasContextReset = initCanvasContextObserver(
      win,
      blockClass,
      blockSelector,
      false,
    );
    const canvas2DReset = initCanvas2DMutationObserver(
      processMutation,
      win,
      blockClass,
      blockSelector,
    );

    const canvasWebGL1and2Reset = initCanvasWebGLMutationObserver(
      processMutation,
      win,
      blockClass,
      blockSelector,
    );

    resetObservers = () => {
      canvasContextReset();
      canvas2DReset();
      canvasWebGL1and2Reset();
      cancelAnimationFrame(rafId);
    };
  };

  if (recordCanvas && sampling === 'all') initCanvasMutationObserver();
  if (recordCanvas && typeof sampling === 'number')
    initCanvasFPSObserver(sampling);

  return {
    reset() {
      pendingCanvasMutations.clear();
      resetObservers?.();
    },
    freeze() {
      frozen = true;
    },
    unfreeze() {
      frozen = false;
    },
    lock() {
      locked = true;
    },
    unlock() {
      locked = false;
    },
  };
}
