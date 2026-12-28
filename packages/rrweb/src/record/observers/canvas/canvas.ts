import type { ICanvas } from '@faststats-internal/rrweb-snapshot';
import type {
  blockClass,
  IWindow,
  listenerHandler,
} from '@faststats-internal/rrweb-types';
import { overrideFunction } from '@faststats-internal/rrweb-utils';
import { isBlocked } from '../../../utils';

export default function initCanvasContextObserver(
  win: IWindow,
  blockClass: blockClass,
  blockSelector: string | null,
  setPreserveDrawingBufferToTrue: boolean,
): listenerHandler {
  return overrideFunction(win.HTMLCanvasElement.prototype, 'getContext', {
    apply(
      target,
      canvas: ICanvas,
      [contextType, ...args]: [string, ...unknown[]],
    ) {
      if (!isBlocked(canvas, blockClass, blockSelector, true)) {
        const ctxName =
          contextType === 'experimental-webgl' ? 'webgl' : contextType;
        if (!('__context' in canvas)) (canvas as ICanvas).__context = ctxName;

        if (
          setPreserveDrawingBufferToTrue &&
          ['webgl', 'webgl2'].includes(ctxName)
        ) {
          if (args[0] && typeof args[0] === 'object') {
            (args[0] as WebGLContextAttributes).preserveDrawingBuffer = true;
          } else {
            args[0] = { preserveDrawingBuffer: true };
          }
        }
      }
      return Reflect.apply(target, canvas, [contextType, ...args]) as unknown;
    },
  });
}
