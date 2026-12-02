import { flushSync, mount, unmount } from 'svelte';
import PlayerComponent from './Player.svelte';
import { createProps } from './props.svelte';
import type { RRwebPlayerOptions, RRwebPlayerExpose } from './types';

type PlayerProps = RRwebPlayerOptions['props'];

/**
 * The rrweb-player UI.
 *
 * Svelte 5 components are functions, so this class keeps the class API of
 * earlier versions: `new rrwebPlayer({ target, props })`, the player methods,
 * and `$set`, `$on` and `$destroy`.
 */
export class Player implements RRwebPlayerExpose {
  readonly addEventListener: RRwebPlayerExpose['addEventListener'];
  readonly addEvent: RRwebPlayerExpose['addEvent'];
  readonly getMetaData: RRwebPlayerExpose['getMetaData'];
  readonly getReplayer: RRwebPlayerExpose['getReplayer'];
  readonly getMirror: RRwebPlayerExpose['getMirror'];
  readonly toggle: RRwebPlayerExpose['toggle'];
  readonly setSpeed: RRwebPlayerExpose['setSpeed'];
  readonly toggleSkipInactive: RRwebPlayerExpose['toggleSkipInactive'];
  readonly toggleFullscreen: RRwebPlayerExpose['toggleFullscreen'];
  readonly triggerResize: RRwebPlayerExpose['triggerResize'];
  readonly play: RRwebPlayerExpose['play'];
  readonly pause: RRwebPlayerExpose['pause'];
  readonly goto: RRwebPlayerExpose['goto'];
  readonly playRange: RRwebPlayerExpose['playRange'];

  readonly #component: RRwebPlayerExpose;
  readonly #props: ReturnType<typeof createProps<PlayerProps>>;

  constructor(
    options: {
      // for compatibility
      data?: RRwebPlayerOptions['props'];
    } & RRwebPlayerOptions,
  ) {
    this.#props = createProps<PlayerProps>({
      ...(options.data || options.props),
    });
    const component = mount(PlayerComponent, {
      target: options.target,
      props: this.#props.props,
    });
    // Run onMount now, like Svelte 4 did, so the methods work right away.
    flushSync();
    this.#component = component;
    // The exports are closures, so they keep working when destructured.
    this.addEventListener = component.addEventListener;
    this.addEvent = component.addEvent;
    this.getMetaData = component.getMetaData;
    this.getReplayer = component.getReplayer;
    this.getMirror = component.getMirror;
    this.toggle = component.toggle;
    this.setSpeed = component.setSpeed;
    this.toggleSkipInactive = component.toggleSkipInactive;
    this.toggleFullscreen = component.toggleFullscreen;
    this.triggerResize = component.triggerResize;
    this.play = component.play;
    this.pause = component.pause;
    this.goto = component.goto;
    this.playRange = component.playRange;
  }

  /**
   * Updates props, e.g. `width` and `height`; call `triggerResize` afterwards.
   */
  $set(props: Partial<PlayerProps>): void {
    this.#props.set(props);
    flushSync();
  }

  /**
   * @deprecated The player emits no component events, so listeners are never
   * called. Use `addEventListener` for replayer and UI events.
   */
  readonly $on: (
    type: string,
    callback: (event: CustomEvent<unknown>) => void,
  ) => () => void = () => () => undefined;

  /**
   * Removes the player from the DOM and stops the replay.
   */
  $destroy(): void {
    void unmount(this.#component);
  }
}

export default Player;

export type { annotationData } from '@faststats-internal/rrweb-types';
