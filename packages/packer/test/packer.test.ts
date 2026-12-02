import { describe, it, expect, vi } from 'vitest';
import { pack, unpack } from '../src';
import { type eventWithTime, EventType } from '@faststats-internal/rrweb-types';
import { MARK } from '../src/base';
import { makeFixtureEvents } from './fixtures/events';
import packedWithFflate049 from './fixtures/packed-fflate-0.4.9.json';

const event: eventWithTime = {
  type: EventType.DomContentLoaded,
  data: {},
  timestamp: new Date('2020-01-01').getTime(),
};

describe('pack', () => {
  it('can pack event', () => {
    const packedData = pack(event);
    expect(packedData).toMatchSnapshot();
  });
});

describe('unpack', () => {
  it('is compatible with unpacked data 1', () => {
    const result = unpack(event as unknown as string);
    expect(result).toEqual(event);
  });

  it('is compatible with unpacked data 2', () => {
    const result = unpack(JSON.stringify(event));
    expect(result).toEqual(event);
  });

  it('stop on unknown data format', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {
      /* empty */
    });

    expect(() => unpack('[""]')).toThrow('Unknown data format.');

    expect(consoleSpy).toHaveBeenCalled();
    vi.resetAllMocks();
  });

  it('can unpack packed data', () => {
    const packedData = pack(event);
    const result = unpack(packedData);
    expect(result).toEqual({
      ...event,
      v: MARK,
    });
  });

  it('can unpack data packed by older packer builds (fflate 0.4.9)', () => {
    const events = makeFixtureEvents();
    expect(packedWithFflate049).toHaveLength(events.length);
    packedWithFflate049.forEach((packed, i) => {
      expect(unpack(packed)).toEqual({ ...events[i], v: MARK });
    });
  });

  it('round-trips the fixture events', () => {
    for (const event of makeFixtureEvents()) {
      expect(unpack(pack(event))).toEqual({ ...event, v: MARK });
    }
  });
});
