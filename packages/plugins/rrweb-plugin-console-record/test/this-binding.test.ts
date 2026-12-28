/**
 * @vitest-environment jsdom
 */
import { describe, it, expect } from 'vitest';
import { getRecordConsolePlugin } from '../src';
import type { IWindow } from '@faststats-internal/rrweb-types';

describe('rrweb-plugin-console-record this-binding', () => {
  it('invokes the original console method with the logger as `this`', () => {
    // Native console implementations in some contexts (observed in Chrome
    // extension content scripts) throw "Illegal invocation" if the method
    // is applied with an incorrect receiver. Simulate that here: if the
    // wrapper ever calls through with the wrong `this`, this logger throws.
    let capturedThis: unknown;
    const fakeLogger = {
      log(...args: unknown[]) {
        capturedThis = this;
      },
    };

    const plugin = getRecordConsolePlugin({
      level: ['log'],
      logger: fakeLogger,
    });

    const stop = plugin.observer(
      () => {
        //
      },
      window,
      plugin.options,
    );

    fakeLogger.log('hello');

    expect(capturedThis).toBe(fakeLogger);
    stop();
  });

  it('exposes the original method, and keeps later patches when stopped', () => {
    const logged: unknown[] = [];
    const log = (...args: unknown[]) => logged.push(...args);
    const logger = { log } as {
      log: typeof log & { __rrweb_original__?: unknown };
    };
    const events: unknown[] = [];
    const plugin = getRecordConsolePlugin({ level: ['log'], logger });
    const stop = plugin.observer(
      (event: unknown) => events.push(event),
      window as IWindow,
      plugin.options,
    );
    expect(logger.log.__rrweb_original__).toBe(log);

    const recorded = logger.log;
    const laterPatch = (...args: unknown[]) => recorded(...args);
    logger.log = laterPatch;
    logger.log('recorded');
    stop();
    logger.log('after stop');

    expect(logger.log).toBe(laterPatch);
    expect(logged).toEqual(['recorded', 'after stop']);
    expect(events).toHaveLength(1);
  });
});
