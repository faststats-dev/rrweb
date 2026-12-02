import {
  encode,
  decode,
  encodeNative,
  encodeFallback,
  decodeNative,
  decodeFallback,
  decodeLenient,
} from '../src/base64';

type Codec = {
  encode: (arraybuffer: ArrayBuffer) => string;
  decode: (base64: string) => ArrayBuffer;
};

const hasNative =
  typeof (Uint8Array.prototype as { toBase64?: unknown }).toBase64 ===
    'function' &&
  typeof (Uint8Array as { fromBase64?: unknown }).fromBase64 === 'function';

// Deterministic pseudo-random bytes (xorshift32), so failures are reproducible.
function bytesOfSize(size: number, seed = size + 1): Uint8Array {
  const bytes = new Uint8Array(size);
  let x = seed | 0 || 1;
  for (let i = 0; i < size; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    bytes[i] = x & 0xff;
  }
  return bytes;
}

function sameBytes(a: ArrayBuffer, b: Uint8Array): boolean {
  return Buffer.from(a).equals(Buffer.from(b.buffer, b.byteOffset, b.length));
}

const sizes = [
  0,
  1,
  2,
  3,
  4,
  5,
  6,
  7,
  11,
  64,
  255,
  1023,
  0x7fff,
  0x8000,
  0x8001,
  3 * 0x8000 + 2,
  1.5 * 1024 * 1024 + 1,
];

// Known vectors, as produced by base64-arraybuffer and Node's Buffer.
const vectors: [number[], string][] = [
  [[], ''],
  [[0], 'AA=='],
  [[255], '/w=='],
  [[0, 1], 'AAE='],
  [[1, 2, 3], 'AQID'],
  [[0xfb, 0xff], '+/8='],
  [[0xfb, 0xff, 0xbf], '+/+/'],
  [[104, 101, 108, 108, 111], 'aGVsbG8='],
];

// Malformed input and what base64-arraybuffer decoded it to.
const lenientVectors: [string, number[]][] = [
  // missing padding
  ['QQ', [65]],
  ['QUI', [65, 66]],
  ['QUJDRA', [65, 66, 67, 68]],
  ['QUJDREU', [65, 66, 67, 68, 69]],
  ['QUJDRA=', [65, 66, 67, 68]],
  // non-zero trailing bits
  ['QR==', [65]],
  ['QUJ=', [65, 66]],
  // malformed padding
  ['QQ=', [65]],
  ['QQ===', [65]],
  ['AA==AAAA', [0, 0, 0, 0, 0, 0]],
  // characters outside the alphabet decode as zero bits
  ['ab-_cd==', [105, 176, 0, 113]],
  ['ab$!cd==', [105, 176, 0, 113]],
  // a trailing single character is dropped
  ['QUJDREUx2', [65, 66, 67, 68, 69, 49]],
  ['A', []],
  ['=', []],
];

function describeCodec(codec: Codec) {
  it.each(vectors)('encodes %j as %j', (bytes, base64) => {
    expect(codec.encode(new Uint8Array(bytes).buffer)).toBe(base64);
  });

  it.each(vectors)('decodes %j from %j', (bytes, base64) => {
    expect(Array.from(new Uint8Array(codec.decode(base64)))).toEqual(bytes);
  });

  it.each(sizes)('round-trips %i bytes like Buffer', (size) => {
    const bytes = bytesOfSize(size);
    const expected = Buffer.from(bytes).toString('base64');
    expect(codec.encode(bytes.buffer)).toBe(expected);

    const decoded = codec.decode(expected);
    expect(decoded).toBeInstanceOf(ArrayBuffer);
    expect(decoded.byteLength).toBe(size);
    expect(sameBytes(decoded, bytes)).toBe(true);

    // base64-arraybuffer accepted input without padding
    const unpadded = codec.decode(expected.replace(/=+$/, ''));
    expect(sameBytes(unpadded, bytes)).toBe(true);
  });
}

describe('base64', () => {
  describe.skipIf(!hasNative)('native path', () => {
    describeCodec({ encode: encodeNative, decode: decodeNative });
  });

  describe('btoa/atob fallback path', () => {
    describeCodec({ encode: encodeFallback, decode: decodeFallback });
  });

  describe('lenient decoder', () => {
    describeCodec({ encode: encodeFallback, decode: decodeLenient });

    it.each(lenientVectors)('decodes %j to %j', (base64, bytes) => {
      expect(Array.from(new Uint8Array(decodeLenient(base64)))).toEqual(bytes);
    });
  });

  describe('public API', () => {
    describeCodec({ encode, decode });

    it.each(lenientVectors)(
      'decodes malformed %j to %j without throwing',
      (base64, bytes) => {
        expect(Array.from(new Uint8Array(decode(base64)))).toEqual(bytes);
      },
    );
  });

  describe('public API without the native methods', () => {
    const proto = Uint8Array.prototype as { toBase64?: unknown };
    const ctor = Uint8Array as { fromBase64?: unknown };
    const toBase64 = Object.getOwnPropertyDescriptor(proto, 'toBase64');
    const fromBase64 = Object.getOwnPropertyDescriptor(ctor, 'fromBase64');
    const module: Codec = { encode, decode };

    beforeAll(async () => {
      delete proto.toBase64;
      delete ctor.fromBase64;
      vi.resetModules();
      const fresh = await import('../src/base64');
      module.encode = fresh.encode;
      module.decode = fresh.decode;
    });

    afterAll(() => {
      if (toBase64) Object.defineProperty(proto, 'toBase64', toBase64);
      if (fromBase64) Object.defineProperty(ctor, 'fromBase64', fromBase64);
    });

    it('does not use the native methods', () => {
      expect(proto.toBase64).toBeUndefined();
      expect(ctor.fromBase64).toBeUndefined();
      expect(module.encode(new Uint8Array([1, 2, 3]).buffer)).toBe('AQID');
    });

    describeCodec({
      encode: (arraybuffer) => module.encode(arraybuffer),
      decode: (base64) => module.decode(base64),
    });

    it.each(lenientVectors)(
      'decodes malformed %j to %j without throwing',
      (base64, bytes) => {
        expect(Array.from(new Uint8Array(module.decode(base64)))).toEqual(
          bytes,
        );
      },
    );
  });
});
