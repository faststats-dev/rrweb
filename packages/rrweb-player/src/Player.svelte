<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { Replayer } from '@faststats-internal/rrweb-replay';
  import { unpack } from '@faststats-internal/rrweb-packer/unpack';
  import type { eventWithTime } from '@faststats-internal/rrweb-types';
  import {
    inlineCss,
    openFullscreen,
    exitFullscreen,
    isFullscreen,
    onFullscreenChange,
  } from './utils';
  import Controller from './Controller.svelte';
  import type { RRwebPlayerOptions, RRwebPlayerExpose } from './types';

  let {
    width = 1024,
    height = 576,
    maxScale = 1,
    events,
    skipInactive = true,
    autoPlay = true,
    speedOption = [1, 2, 4, 8],
    speed = 1,
    showController = true,
    showCaptions = $bindable(true),
    timelineMarkerColor = 'rgb(73, 80, 246)',
    tags = {},
    // color of inactive periods indicator
    inactiveColor = '#D4D4D4',
    // everything else is replayer config
    ...replayerConfig
  }: RRwebPlayerOptions['props'] = $props();

  // The exposed methods are only called once the replayer exists (after mount).
  let replayer: Replayer | undefined = $state.raw();
  let captionText: string | undefined = $state();

  let controller: ReturnType<typeof Controller> | undefined = $state();

  /** The replayer and controller, which exist once the player is mounted. */
  function mounted() {
    if (!replayer || !controller) throw new Error('rrweb-player is not mounted');
    return { replayer, controller };
  }

  const getMirror: RRwebPlayerExpose['getMirror'] = () => mounted().replayer.getMirror();

  const controllerHeight = 80;
  let player: HTMLElement | undefined = $state();
  let frame: HTMLElement;
  let fullscreenListener: undefined | (() => void);
  // size to restore after fullscreen
  let _width = 0;
  let _height = 0;
  const style = $derived(
    inlineCss({
      width: `${width}px`,
      height: `${height}px`,
    }),
  );
  const playerStyle = $derived(
    inlineCss({
      width: `${width}px`,
      height: `${height + (showController ? controllerHeight : 0)}px`,
    }),
  );

  const updateScale = (
    el: HTMLElement,
    frameDimension: { width: number; height: number },
  ) => {
    const widthScale = width / frameDimension.width;
    const heightScale = height / frameDimension.height;
    const scale = [widthScale, heightScale];
    if (maxScale) scale.push(maxScale);
    el.style.transform =
      `scale(${Math.min(...scale)})` + 'translate(-50%, -50%)';
  };

  const triggerResize: RRwebPlayerExpose['triggerResize'] = () => {
    const { wrapper, iframe } = mounted().replayer;
    updateScale(wrapper, {
      width: iframe.offsetWidth,
      height: iframe.offsetHeight,
    });
  };

  function toggleFullscreen() {
    if (player) {
      isFullscreen() ? exitFullscreen() : openFullscreen(player);
    }
  }

  // Controller UI events forwarded to listeners registered via addEventListener
  const uiEventListeners = new Map<string, Array<(detail: unknown) => unknown>>();
  const forwardUIEvent = (type: string, detail: unknown) => {
    uiEventListeners.get(type)?.forEach((handler) => handler(detail));
  };

  const addEventListener: RRwebPlayerExpose['addEventListener'] = (
    event: string,
    handler: (detail: unknown) => unknown,
  ) => {
    mounted().replayer.on(event, handler);
    switch (event) {
      case 'ui-update-current-time':
      case 'ui-update-progress':
      case 'ui-update-player-state':
        uiEventListeners.set(event, [
          ...(uiEventListeners.get(event) ?? []),
          handler,
        ]);
        break;
      default:
        break;
    }
  };

  const addEvent: RRwebPlayerExpose['addEvent'] = (event: eventWithTime) => {
    mounted().replayer.addEvent(event); // emits 'events-updated' triggering (private) controller.updateMeta
  };
  const getMetaData: RRwebPlayerExpose['getMetaData'] = () => mounted().replayer.getMetaData();
  const getReplayer: RRwebPlayerExpose['getReplayer'] = () => mounted().replayer;

  // by pass controller methods as public API
  const toggle: RRwebPlayerExpose['toggle'] = () => {
    mounted().controller.toggle();
  };
  const setSpeed: RRwebPlayerExpose['setSpeed'] = (speed: number) => {
    mounted().controller.setSpeed(speed);
  };
  const toggleSkipInactive: RRwebPlayerExpose['toggleSkipInactive'] = () => {
    mounted().controller.toggleSkipInactive();
  };
  const play: RRwebPlayerExpose['play'] = () => {
    mounted().controller.play();
  };
  const pause: RRwebPlayerExpose['pause'] = () => {
    mounted().controller.pause();
  };
  const goto: RRwebPlayerExpose['goto'] = (timeOffset: number, play?: boolean) => {
    mounted().controller.goto(timeOffset, play);
  };
  const playRange: RRwebPlayerExpose['playRange'] = (
    timeOffset: number,
    endTimeOffset: number,
    startLooping = false,
    afterHook: undefined | (() => void) = undefined,
  ) => {
    mounted().controller.playRange(timeOffset, endTimeOffset, startLooping, afterHook);
  };

  onMount(() => {
    // runtime type check
    if (speedOption !== undefined && !Array.isArray(speedOption)) {
      throw new Error('speedOption must be array');
    }
    speedOption.forEach((item) => {
      if (typeof item !== 'number') {
        throw new Error('item of speedOption must be number');
      }
    });
    if (speedOption.indexOf(speed) < 0) {
      throw new Error(`speed must be one of speedOption,
        current config:
        {
          ...
          speed: ${speed},
          speedOption: [${speedOption.toString()}]
          ...
        }
        `);
    }

    const created = new Replayer(events, {
      speed,
      root: frame,
      unpackFn: unpack,
      skipInactive,
      ...replayerConfig,
    });
    replayer = created;

    created.on('resize', (dimension) => {
      updateScale(
        created.wrapper,
        dimension as { width: number; height: number },
      );
    });

    fullscreenListener = onFullscreenChange(() => {
      if (isFullscreen()) {
        setTimeout(() => {
          _width = width;
          _height = height;
          if (!player) return;
          width = player.offsetWidth;
          height =
            player.offsetHeight - (showController ? controllerHeight : 0);
          triggerResize();
        }, 0);
      } else {
        width = _width;
        height = _height;
        triggerResize();
      }
    });
  });

  onDestroy(() => {
    fullscreenListener && fullscreenListener();
  });

  export {
    getMirror,
    triggerResize,
    toggleFullscreen,
    addEventListener,
    addEvent,
    getMetaData,
    getReplayer,
    toggle,
    setSpeed,
    toggleSkipInactive,
    play,
    pause,
    goto,
    playRange,
  };
</script>

<style global>
  @import '@faststats-internal/rrweb-replay/dist/style.css';

  .rr-player {
    position: relative;
    background: white;
    float: left;
    border-radius: 5px;
    box-shadow: 0 24px 48px rgba(17, 16, 62, 0.12);
  }

  .rr-player__viewport {
    position: relative;
  }

  .rr-player__caption {
    bottom: 24px;
    position: absolute;
    left: 8%;
    right: 8%;
    margin: 0 auto;
    width: fit-content;
    max-width: 84%;
    max-height: 45%;
    overflow-y: auto;
    box-sizing: border-box;
    padding: 10px 16px;
    border-radius: 6px;
    background: rgba(24, 29, 40, 0.94);
    color: #fff;
    font: 16px/1.5 system-ui, sans-serif;
    text-align: center;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .rr-player__frame {
    overflow: hidden;
  }

  .replayer-wrapper {
    float: left;
    clear: both;
    transform-origin: top left;
    left: 50%;
    top: 50%;
  }

  .replayer-wrapper > iframe {
    border: none;
  }
</style>

<div
  class="rr-player"
  bind:this={player}
  style={playerStyle}
  style:--rr-timeline-marker-panel-width={`${Math.min(280, width * 0.7)}px`}
  style:--rr-timeline-marker-panel-height={`${Math.max(48, height - 32)}px`}
>
  <div class="rr-player__viewport" {style}>
    <div class="rr-player__frame" bind:this={frame} {style}></div>
    <div role="status" aria-live="polite" aria-atomic="true">
      {#if captionText !== undefined}
        <div class="rr-player__caption">{captionText}</div>
      {/if}
    </div>
  </div>
  {#if replayer}
    <Controller
      bind:this={controller}
      {replayer}
      bind:captionText
      bind:showCaptions
      {showController}
      {autoPlay}
      {speedOption}
      {skipInactive}
      {tags}
      {timelineMarkerColor}
      {inactiveColor}
      onfullscreen={() => toggleFullscreen()}
      onuievent={forwardUIEvent}
    />
  {/if}
</div>
