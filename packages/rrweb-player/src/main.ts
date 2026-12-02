import { createClassComponent } from 'svelte/legacy';
import PlayerComponent from './Player.svelte';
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

  readonly #component: ReturnType<
    typeof createClassComponent<
      PlayerProps,
      RRwebPlayerExpose,
      Record<string, CustomEvent<unknown>>,
      Record<string, never>
    >
  >;

  constructor(
    options: {
      // for compatibility
      data?: RRwebPlayerOptions['props'];
    } & RRwebPlayerOptions,
  ) {
    // Mounts synchronously, like Svelte 4 did, so the methods work right away.
    const component = createClassComponent<
      PlayerProps,
      RRwebPlayerExpose,
      Record<string, CustomEvent<unknown>>,
      Record<string, never>
    >({
      component: PlayerComponent,
      target: options.target,
      props: options.data || options.props,
    });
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
    this.#component.$set(props);
  }

  /**
   * Listens to a component event and returns a function that removes the listener.
   */
  $on(
    type: string,
    callback: (event: CustomEvent<unknown>) => void,
  ): () => void {
    return this.#component.$on(type, callback);
  }

  /**
   * Removes the player from the DOM and stops the replay.
   */
  $destroy(): void {
    this.#component.$destroy();
  }
}

export default Player;

export type { annotationData } from '@rrweb/types';
