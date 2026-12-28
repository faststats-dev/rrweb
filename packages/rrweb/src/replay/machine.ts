import type { playerConfig } from '../types';
import {
  type eventWithTime,
  ReplayerEvents,
  EventType,
  type Emitter,
  IncrementalSource,
} from '@faststats-internal/rrweb-types';
import { Timer, addDelay } from './timer';

export type PlayerContext = {
  events: eventWithTime[];
  timer: Timer;
  timeOffset: number;
  baselineTime: number;
  lastPlayedEvent: eventWithTime | null;
};
export type PlayerEvent =
  | {
      type: 'PLAY';
      payload: {
        timeOffset: number;
      };
    }
  | {
      type: 'CAST_EVENT';
      payload: {
        event: eventWithTime;
      };
    }
  | { type: 'PAUSE' }
  | { type: 'TO_LIVE'; payload: { baselineTime?: number } }
  | {
      type: 'STALL';
    }
  | {
      type: 'END';
    };

/** A state of a player or its speed. Replaced, not changed, by the next one. */
export type State<Value extends string, Context> = {
  value: Value;
  context: Context;
  matches(value: Value): boolean;
};
export type PlayerMachineState = State<
  'playing' | 'paused' | 'stalled' | 'live',
  PlayerContext
>;
export type SpeedMachineState = State<'normal' | 'skipping', SpeedContext>;

/**
 * Keeps a state. `getTransition` returns what an event changes, if anything,
 * and an action to run then. Listeners are called after every event.
 */
function createService<Value extends string, Context, Event>(
  initialValue: Value,
  initialContext: Context,
  getTransition: (
    state: State<Value, Context>,
    event: Event,
  ) =>
    | {
        value?: Value;
        context?: Partial<Context>;
        action?: (context: Context) => void;
      }
    | undefined,
) {
  const createState = (
    value: Value,
    context: Context,
  ): State<Value, Context> => ({
    value,
    context,
    matches: (other) => other === value,
  });
  let state = createState(initialValue, initialContext);
  const listeners = new Set<(state: State<Value, Context>) => void>();

  return {
    get state() {
      return state;
    },
    send(event: Event) {
      const { value, context, action } = getTransition(state, event) ?? {};
      state = createState(
        value ?? state.value,
        context ? { ...state.context, ...context } : state.context,
      );
      // may send events itself, so listeners get the state after those
      action?.(state.context);
      listeners.forEach((listener) => listener(state));
    },
    subscribe(listener: (state: State<Value, Context>) => void) {
      listeners.add(listener);
      listener(state);
      return { unsubscribe: () => listeners.delete(listener) };
    },
  };
}

/**
 * If the array have multiple meta and fullsnapshot events,
 * return the events from last meta to the end.
 */
export function discardPriorSnapshots(
  events: eventWithTime[],
  baselineTime: number,
): eventWithTime[] {
  for (let idx = events.length - 1; idx >= 0; idx--) {
    const event = events[idx];
    if (event.type === EventType.Meta) {
      if (event.timestamp <= baselineTime) {
        return events.slice(idx);
      }
    }
  }
  return events;
}

export function findEventIndex(
  events: eventWithTime[],
  timestamp: number,
): number {
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid].timestamp < timestamp) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

type PlayerAssets = {
  emitter: Emitter;
  applyEventsSynchronously: (events: Array<eventWithTime>) => void;
  getCastFn: (event: eventWithTime, isSync: boolean) => () => void;
  isStallMarker: (event: eventWithTime) => boolean;
};
export function createPlayerService(
  context: PlayerContext,
  { getCastFn, applyEventsSynchronously, emitter, isStallMarker }: PlayerAssets,
) {
  const scheduleEvents = (ctx: PlayerContext, events: eventWithTime[]) => {
    const { timer, baselineTime } = ctx;
    for (const event of events) {
      addDelay(event, baselineTime);
      if (isStallMarker(event)) {
        timer.addAction({
          doAction: () => stallMarkerReached(event),
          delay: event.delay!,
        });
        return; // don't schedule events after a stall marker
      }
      timer.addAction({
        doAction: getCastFn(event, false),
        delay: event.delay!,
      });
    }
  };

  const stallMarkerReached = (marker: eventWithTime) => {
    const ctx = service.state.context;
    const markerIndex = ctx.events.indexOf(marker);
    if (
      !isStallMarker(marker) || // controller no longer considers event a stall
      markerIndex === -1 // or has removed the event directly
    ) {
      const scheduleFrom =
        markerIndex !== -1
          ? markerIndex
          : findEventIndex(ctx.events, marker.timestamp);
      scheduleEvents(ctx, ctx.events.slice(scheduleFrom));
    } else {
      // marker hasn't been cleared, so enter stall
      service.send({ type: 'STALL' });
    }
  };

  const play = (ctx: PlayerContext) => {
    // We do not have the ability to undo events i.e. apply backwards.
    // To play at a given target timeOffset (baselineTime) we
    // gather all events from most recent prior fullFullSnapshot forwards,
    // casting event before baselineTime synchronously, and scheduling
    // casting of upcoming events asynchronously with timer
    const { timer, events, baselineTime, lastPlayedEvent } = ctx;
    timer.clear();

    for (const event of events) {
      // TODO: improve this API
      addDelay(event, baselineTime);
    }
    const neededEvents = discardPriorSnapshots(events, baselineTime);

    let lastPlayedTimestamp = lastPlayedEvent?.timestamp;
    if (
      lastPlayedEvent?.type === EventType.IncrementalSnapshot &&
      lastPlayedEvent.data.source === IncrementalSource.MouseMove
    ) {
      lastPlayedTimestamp =
        lastPlayedEvent.timestamp +
        lastPlayedEvent.data.positions[0]?.timeOffset;
    }
    if (baselineTime < (lastPlayedTimestamp || 0)) {
      emitter.emit(ReplayerEvents.PlayBack);
    }

    const syncEvents = new Array<eventWithTime>();
    let scheduleStart = neededEvents.length;
    for (let i = 0; i < neededEvents.length; i++) {
      const event = neededEvents[i];
      if (
        lastPlayedTimestamp &&
        lastPlayedTimestamp < baselineTime &&
        (event.timestamp <= lastPlayedTimestamp || event === lastPlayedEvent)
      ) {
        // don't reapply already played
        continue;
      }
      if (isStallMarker(event)) {
        // a stall marker prior to requested playhead. break so we
        // don't apply any syncEvents between stall marker and playhead
        scheduleStart = i;
        break;
      }
      if (event.timestamp < baselineTime) {
        syncEvents.push(event);
      } else {
        scheduleStart = i;
        break;
      }
    }
    applyEventsSynchronously(syncEvents);
    scheduleEvents(ctx, neededEvents.slice(scheduleStart));
    emitter.emit(ReplayerEvents.Flush);
    timer.start();
  };

  const service = createService<
    PlayerMachineState['value'],
    PlayerContext,
    PlayerEvent
  >('paused', context, ({ value, context }, event) => {
    if (event.type === 'CAST_EVENT')
      return { context: { lastPlayedEvent: event.payload.event } };
    if (value === 'live') return;

    const leaveStall = () => {
      if (value === 'stalled') emitter.emit(ReplayerEvents.StallEnd);
    };
    switch (event.type) {
      case 'PLAY': {
        const { timeOffset } = event.payload;
        return {
          value: 'playing',
          context: {
            timeOffset,
            baselineTime: context.events[0].timestamp + timeOffset,
          },
          action(ctx) {
            leaveStall();
            play(ctx);
          },
        };
      }
      case 'PAUSE':
        if (value === 'paused') return;
        return {
          value: 'paused',
          action({ timer }) {
            leaveStall();
            timer.clear();
          },
        };
      case 'END':
        if (value !== 'playing') return;
        return {
          value: 'paused',
          context: { lastPlayedEvent: null },
          action: ({ timer }) => timer.clear(),
        };
      case 'STALL':
        if (value === 'stalled') return;
        return {
          value: 'stalled',
          action({ timer }) {
            timer.clear();
            emitter.emit(ReplayerEvents.StallStart);
          },
        };
      case 'TO_LIVE':
        if (value !== 'paused') return;
        return {
          value: 'live',
          context: { baselineTime: event.payload.baselineTime || Date.now() },
          action: ({ timer }) => timer.start(),
        };
    }
  });
  return service;
}

export type SpeedContext = {
  normalSpeed: playerConfig['speed'];
  timer: Timer;
};

export type SpeedEvent =
  | {
      type: 'FAST_FORWARD';
      payload: { speed: playerConfig['speed'] };
    }
  | {
      type: 'BACK_TO_NORMAL';
    }
  | {
      type: 'SET_SPEED';
      payload: { speed: playerConfig['speed'] };
    };

export function createSpeedService(context: SpeedContext) {
  return createService<SpeedMachineState['value'], SpeedContext, SpeedEvent>(
    'normal',
    context,
    ({ value, context: { timer, normalSpeed } }, event) => {
      switch (event.type) {
        case 'SET_SPEED':
          return {
            value: 'normal',
            action: () => timer.setSpeed(event.payload.speed),
          };
        case 'FAST_FORWARD':
          if (value === 'skipping') return;
          return {
            value: 'skipping',
            context: { normalSpeed: timer.speed },
            action: () => timer.setSpeed(event.payload.speed),
          };
        case 'BACK_TO_NORMAL':
          if (value === 'normal') return;
          return {
            value: 'normal',
            action: () => timer.setSpeed(normalSpeed),
          };
      }
    },
  );
}
