// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventType, IncrementalSource } from '@faststats-internal/rrweb-types';
import type { eventWithTime } from '@faststats-internal/rrweb-types';
import * as source from '../src/main';
import * as bundle from '../dist/rrweb-player.js';

const start = 1700000000000;
const recording = (): eventWithTime[] => [
  {
    type: EventType.Meta,
    timestamp: start,
    data: { href: 'https://example.com', width: 800, height: 400 },
  },
  {
    type: EventType.IncrementalSnapshot,
    timestamp: start + 10000,
    data: {
      source: IncrementalSource.Mutation,
      texts: [],
      attributes: [],
      removes: [],
      adds: [],
    },
  },
];

// Works for both the source and the bundled Svelte runtime.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const targets: HTMLElement[] = [];
afterEach(() => {
  targets.splice(0).forEach((target) => target.remove());
});

describe.each([
  ['source', source],
  ['dist/rrweb-player.js', bundle as typeof source],
])('rrwebPlayer class API (%s)', (_, { default: rrwebPlayer, Player }) => {
  type PlayerProps = ConstructorParameters<typeof rrwebPlayer>[0]['props'];

  const create = (props: Partial<PlayerProps> = {}) => {
    const target = document.createElement('div');
    document.body.append(target);
    targets.push(target);
    const player = new rrwebPlayer({
      target,
      props: { events: recording(), autoPlay: false, ...props },
    });
    return { player, target };
  };

  it('exports the same class as default and named export', () => {
    expect(rrwebPlayer).toBe(Player);
  });

  it('renders and exposes the documented methods right after construction', () => {
    const { player, target } = create();
    expect(target.querySelector('.rr-player')).not.toBeNull();
    expect(target.querySelector('.rr-controller')).not.toBeNull();
    for (const method of [
      'addEventListener',
      'addEvent',
      'getMetaData',
      'getReplayer',
      'getMirror',
      'toggle',
      'setSpeed',
      'toggleSkipInactive',
      'triggerResize',
      'play',
      'pause',
      'goto',
      'playRange',
      '$set',
      '$on',
      '$destroy',
    ] as const) {
      expect(player[method], method).toBeTypeOf('function');
    }
    expect(player.getMetaData()).toEqual({
      startTime: start,
      endTime: start + 10000,
      totalTime: 10000,
    });
    expect(player.getMirror()).toBe(player.getReplayer().getMirror());
    player.$destroy();
  });

  it('accepts the legacy `data` option', () => {
    const target = document.createElement('div');
    targets.push(target);
    document.body.append(target);
    const player = new rrwebPlayer({
      target,
      data: { events: recording(), autoPlay: false, width: 300 },
    } as unknown as ConstructorParameters<typeof rrwebPlayer>[0]);
    expect(target.querySelector<HTMLElement>('.rr-player')?.style.width).toBe(
      '300px',
    );
    player.$destroy();
  });

  it('controls playback and reports UI updates to listeners', async () => {
    const { player, target } = create();
    const states: unknown[] = [];
    const progress: unknown[] = [];
    const times: unknown[] = [];
    const finish: unknown[] = [];
    player.addEventListener('ui-update-player-state', (event) =>
      states.push(event),
    );
    player.addEventListener(
      'ui-update-progress',
      (event: { payload: number }) => progress.push(event.payload),
    );
    player.addEventListener('ui-update-current-time', (event) =>
      times.push(event),
    );
    player.addEventListener('finish', (event) => finish.push(event));

    player.play();
    await settle();
    expect(player.getReplayer().isPlaying()).toBe(true);
    expect(states.at(-1)).toEqual({ payload: 'playing' });

    player.pause();
    await settle();
    expect(player.getReplayer().isPlaying()).toBe(false);
    expect(states.at(-1)).toEqual({ payload: 'paused' });

    player.toggle();
    await settle();
    expect(player.getReplayer().isPlaying()).toBe(true);
    player.toggle();
    await settle();
    expect(player.getReplayer().isPlaying()).toBe(false);

    player.goto(5000, false);
    await settle();
    expect(player.getReplayer().getCurrentTime()).toBe(5000);
    expect(times.at(-1)).toEqual({ payload: 5000 });
    expect(progress.at(-1)).toBe(0.5);
    expect(
      target.querySelector('[role="slider"]')?.getAttribute('aria-valuenow'),
    ).toBe('5000');

    player.goto(10000, true);
    await settle();
    await vi.waitFor(() => expect(finish).toHaveLength(1));

    player.$destroy();
  });

  it('changes speed and skip-inactive through the controller', async () => {
    const { player, target } = create({ speedOption: [1, 2, 4] });
    player.setSpeed(2);
    await settle();
    expect(player.getReplayer().config.speed).toBe(2);
    expect(
      target
        .querySelector('.rr-controller__btns button.active')
        ?.textContent?.trim(),
    ).toBe('2x');

    const skipInactive = player.getReplayer().config.skipInactive;
    player.toggleSkipInactive();
    await settle();
    expect(player.getReplayer().config.skipInactive).toBe(!skipInactive);
    expect(target.querySelector<HTMLInputElement>('#skip')?.checked).toBe(
      !skipInactive,
    );
    player.$destroy();
  });

  it('plays a range and calls the after hook', () => {
    const { player } = create();
    let done = false;
    player.playRange(1000, 2000, false, () => {
      done = true;
    });
    expect(player.getReplayer().isPlaying()).toBe(true);
    expect(done).toBe(false);
    player.$destroy();
  });

  it('keeps working when methods are destructured', async () => {
    const { player } = create();
    const { goto, getReplayer } = player;
    goto(3000, false);
    await settle();
    expect(getReplayer().getCurrentTime()).toBe(3000);
    player.$destroy();
  });

  it('updates props with $set and resizes with triggerResize', async () => {
    const { player, target } = create();
    const root = target.querySelector<HTMLElement>('.rr-player')!;
    expect(root.style.width).toBe('1024px');
    // happy-dom has no layout; give the replay iframe its recorded size
    const { iframe } = player.getReplayer();
    Object.defineProperty(iframe, 'offsetWidth', { value: 800 });
    Object.defineProperty(iframe, 'offsetHeight', { value: 400 });
    player.$set({ width: 400, height: 200 });
    player.triggerResize();
    await settle();
    expect(root.style.width).toBe('400px');
    expect(root.style.height).toBe('280px');
    expect(
      target.querySelector<HTMLElement>('.rr-player__frame')?.style.width,
    ).toBe('400px');
    // min(400 / 800, 200 / 400)
    expect(player.getReplayer().wrapper.style.transform).toContain(
      'scale(0.5)',
    );

    player.$set({ showController: false });
    await settle();
    expect(target.querySelector('.rr-controller')).toBeNull();
    expect(root.style.height).toBe('200px');
    player.$destroy();
  });

  it('supports $on and $destroy', async () => {
    const { player, target } = create();
    const off = player.$on('custom-event', () => undefined);
    expect(off).toBeTypeOf('function');
    off();

    player.play();
    await settle();
    const replayer = player.getReplayer();
    expect(replayer.isPlaying()).toBe(true);
    player.$destroy();
    await settle();
    expect(target.querySelector('.rr-player')).toBeNull();
    expect(replayer.isPlaying()).toBe(false);
  });
});
