/**
 * Base64 encoding and decoding for ArrayBuffers, used for canvas data.
 *
 * Replaces the `base64-arraybuffer` package and stays compatible with it:
 * `encode` produces standard base64 with `=` padding, and `decode` accepts
 * everything `base64-arraybuffer` accepted, so old and new recordings replay
 * in old and new players.
 *
 * This module is also bundled into the canvas Web Worker, so it must only use
 * APIs that exist in workers (typed arrays, `btoa`, `atob`).
 */

// `Uint8Array.prototype.toBase64` and `Uint8Array.fromBase64` (ES2026) are not
// in every browser we support, nor in TypeScript's lib yet, so they are typed
// as optional here and feature-detected.
type NativeToBase64 = (this: Uint8Array) => string;
type NativeFromBase64 = (base64: string) => { buffer: ArrayBuffer };

const nativeToBase64 = (Uint8Array.prototype as { toBase64?: NativeToBase64 })
  .toBase64;
const nativeFromBase64 = (Uint8Array as { fromBase64?: NativeFromBase64 })
  .fromBase64;

// Large enough to be fast, small enough to stay well below engines'
// maximum argument count for `String.fromCharCode.apply`.
const CHUNK_SIZE = 0x8000;

/**
 * Encodes with the native `Uint8Array.prototype.toBase64`.
 * Only call this when the native API exists.
 */
export function encodeNative(arraybuffer: ArrayBuffer): string {
  return (nativeToBase64 as NativeToBase64).call(new Uint8Array(arraybuffer));
}

/**
 * Encodes with `btoa`, building the binary string in chunks so that large
 * buffers don't overflow the call stack.
 */
export function encodeFallback(arraybuffer: ArrayBuffer): string {
  const bytes = new Uint8Array(arraybuffer);
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    chunks.push(
      String.fromCharCode.apply(
        null,
        bytes.subarray(i, i + CHUNK_SIZE) as unknown as number[],
      ),
    );
  }
  return btoa(chunks.join(''));
}

/**
 * Decodes with the native `Uint8Array.fromBase64`.
 * Only call this when the native API exists. Throws on malformed input.
 */
export function decodeNative(base64: string): ArrayBuffer {
  return (nativeFromBase64 as NativeFromBase64)(base64).buffer;
}

/**
 * Decodes with `atob`. Throws on malformed input.
 */
export function decodeFallback(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const arraybuffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(arraybuffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return arraybuffer;
}

const chars =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
let lookup: Uint8Array | undefined;

/**
 * The decoder from `base64-arraybuffer`, which never throws: characters outside
 * the base64 alphabet decode as zero bits, and leftover characters are
 * dropped. Used only for input the native and `atob` decoders reject, so that
 * such recordings replay exactly as before.
 */
export function decodeLenient(base64: string): ArrayBuffer {
  if (!lookup) {
    lookup = new Uint8Array(256);
    for (let i = 0; i < chars.length; i++) {
      lookup[chars.charCodeAt(i)] = i;
    }
  }
  const len = base64.length;
  let bufferLength = Math.floor(len * 0.75);
  if (base64[len - 1] === '=') {
    bufferLength--;
    if (base64[len - 2] === '=') {
      bufferLength--;
    }
  }
  const arraybuffer = new ArrayBuffer(Math.max(bufferLength, 0));
  const bytes = new Uint8Array(arraybuffer);
  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const encoded1 = lookup[base64.charCodeAt(i)];
    const encoded2 = lookup[base64.charCodeAt(i + 1)];
    const encoded3 = lookup[base64.charCodeAt(i + 2)];
    const encoded4 = lookup[base64.charCodeAt(i + 3)];
    bytes[p++] = (encoded1 << 2) | (encoded2 >> 4);
    bytes[p++] = ((encoded2 & 15) << 4) | (encoded3 >> 2);
    bytes[p++] = ((encoded3 & 3) << 6) | (encoded4 & 63);
  }
  return arraybuffer;
}

/**
 * Encodes an ArrayBuffer as standard base64 with `=` padding.
 */
export function encode(arraybuffer: ArrayBuffer): string {
  return nativeToBase64
    ? encodeNative(arraybuffer)
    : encodeFallback(arraybuffer);
}

/**
 * Decodes base64 into an ArrayBuffer. Never throws.
 */
export function decode(base64: string): ArrayBuffer {
  try {
    return nativeFromBase64 ? decodeNative(base64) : decodeFallback(base64);
  } catch {
    return decodeLenient(base64);
  }
}
