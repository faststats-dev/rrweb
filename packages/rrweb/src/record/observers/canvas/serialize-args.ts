import { encode } from '../../../base64';
import type { CanvasArg } from '@faststats-internal/rrweb-types';

/**
 * The index of each object among those of its class that a context uses, in
 * the order they are first seen, as the replayer counts them. Weak, to not
 * keep the objects in memory.
 */
const indexesOf = new WeakMap<
  RenderingContext,
  { indexes: WeakMap<object, number>; counts: Record<string, number> }
>();

export function saveWebGLVar(value: object, ctx: RenderingContext): number {
  let saved = indexesOf.get(ctx);
  if (!saved) {
    saved = { indexes: new WeakMap(), counts: {} };
    indexesOf.set(ctx, saved);
  }
  const { indexes, counts } = saved;
  let index = indexes.get(value);
  if (index === undefined) {
    const { name } = value.constructor;
    index = counts[name] ?? 0;
    counts[name] = index + 1;
    indexes.set(value, index);
  }
  return index;
}

// from webgl-recorder: https://github.com/evanw/webgl-recorder/blob/bef0e65596e981ee382126587e2dcbe0fc7748e2/webgl-recorder.js#L50-L77
export function serializeArg(value: unknown, ctx: RenderingContext): CanvasArg {
  if (Array.isArray(value)) return serializeArgs(value, ctx);
  if (value === null || typeof value !== 'object') return value as CanvasArg;

  const rr_type = value.constructor.name;
  if (value instanceof ArrayBuffer) {
    return { rr_type: 'ArrayBuffer', base64: encode(value) };
  } else if (value instanceof DataView) {
    return {
      rr_type,
      args: [
        serializeArg(value.buffer, ctx),
        value.byteOffset,
        value.byteLength,
      ],
    };
  } else if (ArrayBuffer.isView(value)) {
    // a typed array; as numbers, since JSON has no bigints
    return { rr_type, args: [Array.from(value as Uint8Array, Number)] };
  } else if (value instanceof HTMLImageElement) {
    return { rr_type, src: value.src };
  } else if (value instanceof HTMLCanvasElement) {
    // TODO: move `toDataURL` to web worker if possible
    // heavy on large canvas
    return { rr_type: 'HTMLImageElement', src: value.toDataURL() };
  } else if (value instanceof ImageData) {
    return {
      rr_type,
      args: [serializeArg(value.data, ctx), value.width, value.height],
    };
  }
  return { rr_type, index: saveWebGLVar(value, ctx) };
}

export const serializeArgs = (args: unknown[], ctx: RenderingContext) =>
  args.map((arg) => serializeArg(arg, ctx));
