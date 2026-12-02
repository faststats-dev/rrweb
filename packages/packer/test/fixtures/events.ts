import type { eventWithTime } from '@faststats-internal/rrweb-types';

/**
 * Deterministic events used to check that data packed by older packer builds
 * still unpacks. `packed-fflate-0.4.9.json` holds these events packed with
 * \@rrweb/packer 2.3.1 (fflate 0.4.9), in the same order.
 */
export function makeFixtureEvents(): eventWithTime[] {
  let seed = 42;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  let noise = '';
  for (let i = 0; i < 4000; i++) {
    noise += String.fromCharCode(32 + Math.floor(random() * 95));
  }

  const adds = [];
  for (let i = 0; i < 500; i++) {
    adds.push({
      parentId: 10 + (i % 7),
      nextId: null,
      node: {
        type: 2,
        tagName: 'div',
        attributes: { class: `item item-${i % 13}`, 'data-index': String(i) },
        childNodes: [],
        id: 100 + i,
      },
    });
  }

  return [
    {
      type: 0,
      data: {},
      timestamp: 1577836800000,
    },
    {
      type: 2,
      data: {
        node: {
          type: 0,
          id: 1,
          childNodes: [
            {
              type: 3,
              id: 2,
              textContent: 'héllo wörld, ünïcödé — 你好，世界 🎉   😀',
            },
          ],
        },
        initialOffset: { top: 0, left: 0 },
      },
      timestamp: 1577836800001,
    },
    {
      type: 3,
      data: {
        source: 0,
        texts: [],
        attributes: [],
        removes: [],
        adds,
      },
      timestamp: 1577836800002,
    },
    {
      type: 5,
      data: {
        tag: 'noise',
        payload: { noise, control: '\u0000\u0001\u007f\u0080ÿ\n\t"\\' },
      },
      timestamp: 1577836800003,
    },
  ] as eventWithTime[];
}
