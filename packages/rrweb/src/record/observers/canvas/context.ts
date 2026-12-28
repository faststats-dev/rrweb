import {
  type blockClass,
  CanvasContext,
  type canvasManagerMutationCallback,
  type canvasMutationCommand,
  type IWindow,
  type listenerHandler,
} from '@faststats-internal/rrweb-types';
import { overrideFunction } from '@faststats-internal/rrweb-utils';
import { hookSetter, isBlocked } from '../../../utils';
import { saveWebGLVar, serializeArgs } from './serialize-args';

type Context =
  | CanvasRenderingContext2D
  | WebGLRenderingContext
  | WebGL2RenderingContext;

// Methods that only read, so replaying them changes nothing. getExtension
// enables features, and the result of getUniformLocation is passed to later calls.
const READ_ONLY =
  /^(get(?!Extension$|UniformLocation$)|is[A-Z]|(measureText|createImageData|checkFramebufferStatus|constructor)$)/;

/** Records the method calls and property changes of all contexts of a type. */
function observeContext(
  prototype: Context | undefined,
  type: CanvasContext,
  cb: canvasManagerMutationCallback,
  win: IWindow,
  blockClass: blockClass,
  blockSelector: string | null,
): listenerHandler[] {
  if (!prototype) return [];

  const record = (
    ctx: Context,
    property: string,
    getCommand: () => Pick<canvasMutationCommand, 'args' | 'setter'>,
  ) => {
    // TODO: this could potentially also be an OffscreenCanvas as well as HTMLCanvasElement
    const canvas = ctx.canvas as HTMLCanvasElement;
    if (
      'tagName' in canvas &&
      !isBlocked(canvas, blockClass, blockSelector, true)
    )
      cb(canvas, { type, property, ...getCommand() } as Parameters<
        typeof cb
      >[1]);
  };

  return Object.entries(Object.getOwnPropertyDescriptors(prototype))
    .filter(([property]) => !READ_ONLY.test(property))
    .map(([property, descriptor]) => {
      if (descriptor.set) {
        return hookSetter(prototype, property, (ctx, v) =>
          record(ctx, property, () => ({ args: [v], setter: true })),
        );
      }
      if (typeof descriptor.value !== 'function') return () => undefined;
      return overrideFunction(prototype, property, {
        apply(target, ctx: Context, args: unknown[]) {
          const result: unknown = Reflect.apply(target, ctx, args);
          const recordCall = () =>
            record(ctx, property, () => ({
              args: serializeArgs(args, win, ctx),
            }));
          if (type === CanvasContext['2D']) {
            // Using setTimeout as toDataURL can be heavy
            // and we'd rather not block the main thread
            setTimeout(recordCall, 0);
          } else {
            saveWebGLVar(result, ctx);
            // readPixels only changes something when it writes to a WebGL2
            // buffer, at an offset, instead of to an array of the page.
            if (property !== 'readPixels' || typeof args[6] === 'number')
              recordCall();
          }
          return result;
        },
      });
    });
}

export default function initCanvasMutationObserver(
  cb: canvasManagerMutationCallback,
  win: IWindow,
  blockClass: blockClass,
  blockSelector: string | null,
): listenerHandler {
  const handlers = (
    [
      [win.CanvasRenderingContext2D, CanvasContext['2D']],
      [win.WebGLRenderingContext, CanvasContext.WebGL],
      [win.WebGL2RenderingContext, CanvasContext.WebGL2],
    ] as const
  ).flatMap(([constructor, type]) =>
    observeContext(
      constructor?.prototype,
      type,
      cb,
      win,
      blockClass,
      blockSelector,
    ),
  );
  return () => handlers.forEach((h) => h());
}
