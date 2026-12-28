import { afterEach, describe, expect, it, vi } from 'vitest';
import { getRecordNetworkPlugin } from '../src';
import type { NetworkData } from '../src';

class MockPerformanceObserver {
  observe() {
    //
  }

  disconnect() {
    //
  }
}

type MockWindow = {
  performance: {
    now: () => number;
    getEntries: () => PerformanceEntry[];
  };
  PerformanceObserver: typeof PerformanceObserver;
  XMLHttpRequest: typeof XMLHttpRequest;
  fetch: typeof fetch;
};

type EntryTiming = Pick<
  PerformanceResourceTiming,
  'startTime' | 'responseEnd' | 'duration'
>;

function createPerformanceEntry(
  url: string,
  initiatorType: 'fetch' | 'xmlhttprequest',
  timing: EntryTiming = { startTime: 0, responseEnd: 1, duration: 1 },
): PerformanceResourceTiming {
  return {
    name: url,
    entryType: 'resource',
    initiatorType,
    ...timing,
    toJSON: () => ({
      name: url,
      entryType: 'resource',
      initiatorType,
    }),
  } as PerformanceResourceTiming;
}

function createNavigationEntry(url: string): PerformanceNavigationTiming {
  return {
    name: url,
    entryType: 'navigation',
    initiatorType: 'navigation',
    startTime: 0,
    responseEnd: 1,
    duration: 1,
    toJSON: () => ({
      name: url,
      entryType: 'navigation',
      initiatorType: 'navigation',
    }),
  } as PerformanceNavigationTiming;
}

async function flushMicrotasks() {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
  }
}

function createMockWindow({
  fetchImpl = () => new Response('ok'),
  initialEntries = [],
}: {
  fetchImpl?: typeof fetch;
  initialEntries?: PerformanceEntry[];
} = {}): MockWindow {
  let now = 0;
  class MockXMLHttpRequest {
    static instances: MockXMLHttpRequest[] = [];

    listeners = new Map<string, Array<() => void>>();
    readyState = 0;
    DONE = 4;
    status = 200;
    response: unknown = '';
    sentBody: Document | XMLHttpRequestBodyInit | null | undefined;

    constructor() {
      MockXMLHttpRequest.instances.push(this);
    }

    open() {
      //
    }

    send(body?: Document | XMLHttpRequestBodyInit | null) {
      this.sentBody = body;
    }

    setRequestHeader() {
      //
    }

    getAllResponseHeaders() {
      return 'content-type: application/json';
    }

    addEventListener(event: string, listener: () => void) {
      const listeners = this.listeners.get(event) || [];
      listeners.push(listener);
      this.listeners.set(event, listeners);
    }

    removeEventListener(event: string, listener: () => void) {
      const listeners = this.listeners.get(event) || [];
      this.listeners.set(
        event,
        listeners.filter((l) => l !== listener),
      );
    }

    complete() {
      this.readyState = this.DONE;
      for (const listener of this.listeners.get('readystatechange') || []) {
        listener();
      }
    }
  }

  return {
    performance: {
      now: () => now++,
      getEntries: () => initialEntries,
    },
    PerformanceObserver:
      MockPerformanceObserver as unknown as typeof PerformanceObserver,
    XMLHttpRequest: MockXMLHttpRequest as unknown as typeof XMLHttpRequest,
    fetch: fetchImpl,
  };
}

describe('rrweb-plugin-network-record', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('records the XHR method passed to open()', async () => {
    const url = 'https://example.com/api';
    const events: NetworkData[] = [];
    const win = createMockWindow();
    const plugin = getRecordNetworkPlugin({
      recordBody: true,
      initiatorTypes: ['xmlhttprequest'],
    });
    const cleanup = plugin.observer(
      (data: NetworkData) => events.push(data),
      win,
      plugin.options,
    );

    const xhr = new win.XMLHttpRequest();
    xhr.open('POST', url);
    xhr.send('{"ok":true}');
    (xhr as unknown as { complete: () => void }).complete();
    await flushMicrotasks();
    cleanup();

    expect(events[0].requests[0].method).toBe('POST');
  });

  it('records each request once when an XHR is reused', async () => {
    vi.useFakeTimers();
    const events: NetworkData[] = [];
    const win = createMockWindow();
    const plugin = getRecordNetworkPlugin({
      recordBody: true,
      initiatorTypes: ['xmlhttprequest'],
    });
    plugin.observer(
      (data: NetworkData) => events.push(data),
      win,
      plugin.options,
    );

    const xhr = new win.XMLHttpRequest();
    for (const name of ['one', 'two']) {
      xhr.open('POST', `https://example.com/${name}`);
      xhr.send(name);
      (xhr as unknown as { complete: () => void }).complete();
    }
    expect(Object.hasOwn(xhr, 'send')).toBe(false);
    await vi.runAllTimersAsync();

    expect(
      events
        .flatMap(({ requests }) => requests)
        .map(({ name, requestBody }) => [name, requestBody]),
    ).toEqual([
      ['https://example.com/one', 'one'],
      ['https://example.com/two', 'two'],
    ]);
  });

  it('allows XHR URLs with credentials', () => {
    const win = createMockWindow();
    const plugin = getRecordNetworkPlugin({
      recordBody: true,
      initiatorTypes: ['xmlhttprequest'],
    });
    plugin.observer(() => undefined, win, plugin.options);
    expect(() =>
      new win.XMLHttpRequest().open('GET', 'https://user:pass@example.com/'),
    ).not.toThrow();
  });

  it('filters initial navigation entries by initiatorTypes', () => {
    const events: NetworkData[] = [];
    const win = createMockWindow({
      initialEntries: [createNavigationEntry('https://example.com/page')],
    });
    const plugin = getRecordNetworkPlugin({
      recordInitialRequests: true,
      initiatorTypes: ['fetch'],
    });
    const cleanup = plugin.observer(
      (data: NetworkData) => events.push(data),
      win,
      plugin.options,
    );
    cleanup();

    expect(events[0]).toEqual({ requests: [], isInitial: true });
  });

  it('records fetch request bodies as serializable text', async () => {
    const url = 'https://example.com/api';
    const events: NetworkData[] = [];
    const win = createMockWindow();
    const plugin = getRecordNetworkPlugin({
      recordBody: true,
      initiatorTypes: ['fetch'],
    });
    const cleanup = plugin.observer(
      (data: NetworkData) => events.push(data),
      win,
      plugin.options,
    );

    await win.fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: 'hello',
    });
    await flushMicrotasks();
    cleanup();

    expect(events[0].requests[0].requestBody).toBe('hello');
  });

  it('forwards fetch(url, init) to the original fetch without replacing it with an internal Request', async () => {
    const url = 'https://example.com/api';
    let downstreamInput: RequestInfo | URL | undefined;
    let downstreamInit: RequestInit | undefined;
    const init = {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: 'hello',
    };
    const win = createMockWindow({
      fetchImpl: (input, requestInit) => {
        downstreamInput = input;
        downstreamInit = requestInit;
        return new Response('ok');
      },
    });
    const plugin = getRecordNetworkPlugin({
      recordBody: true,
      initiatorTypes: ['fetch'],
    });
    const cleanup = plugin.observer(() => undefined, win, plugin.options);

    await win.fetch(url, init);
    cleanup();

    expect(downstreamInput).toBe(url);
    expect(downstreamInit).toBe(init);
  });

  describe('keeps the sub-millisecond start and end times the browser reports', () => {
    // A real entry: rounding gave startTime 3055 and endTime 3217, 162 ms
    // apart, while duration said 161.5.
    const timing = { startTime: 3055.4, responseEnd: 3216.9, duration: 161.5 };

    function expectTiming(
      request: NetworkData['requests'][number],
      expected: EntryTiming = timing,
    ) {
      expect(request.startTime).toBe(expected.startTime);
      expect(request.endTime).toBe(expected.responseEnd);
      expect(request.endTime - request.startTime).toBeCloseTo(
        request.duration,
        6,
      );
    }

    it('for the initial performance entries', () => {
      const url = 'https://example.com/initial';
      const events: NetworkData[] = [];
      const win = createMockWindow({
        initialEntries: [createPerformanceEntry(url, 'fetch', timing)],
      });
      const plugin = getRecordNetworkPlugin({
        recordInitialRequests: true,
        initiatorTypes: ['fetch'],
      });
      const cleanup = plugin.observer(
        (data: NetworkData) => events.push(data),
        win,
        plugin.options,
      );
      cleanup();

      expectTiming(events[0].requests[0]);
    });

    it('for entries the PerformanceObserver reports', () => {
      const url = 'https://example.com/observed';
      const events: NetworkData[] = [];
      let report: PerformanceObserverCallback | undefined;
      class CapturingPerformanceObserver extends MockPerformanceObserver {
        constructor(callback: PerformanceObserverCallback) {
          super();
          report = callback;
        }
      }
      const win = {
        ...createMockWindow(),
        PerformanceObserver:
          CapturingPerformanceObserver as unknown as typeof PerformanceObserver,
      };
      const plugin = getRecordNetworkPlugin({ initiatorTypes: ['fetch'] });
      const cleanup = plugin.observer(
        (data: NetworkData) => events.push(data),
        win,
        plugin.options,
      );
      report?.(
        {
          getEntries: () => [createPerformanceEntry(url, 'fetch', timing)],
        } as unknown as PerformanceObserverEntryList,
        {} as PerformanceObserver,
      );
      cleanup();

      expectTiming(events[0].requests[0]);
    });
  });

  function recordFetch(fetchImpl: typeof fetch, recordBody = true) {
    const requests: NetworkData['requests'] = [];
    const win = createMockWindow({ fetchImpl });
    const plugin = getRecordNetworkPlugin({
      recordBody,
      recordHeaders: true,
      initiatorTypes: ['fetch'],
    });
    const stop = plugin.observer(
      (data: NetworkData) => requests.push(...data.requests),
      win,
      plugin.options,
    );
    return { win, requests, stop };
  }

  /** A response whose body the test sends. */
  function streamingResponse(headers = {}) {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start: (c) => void (controller = c),
      cancel,
    });
    return {
      response: new Response(body, { headers }),
      send: (text: string) =>
        controller.enqueue(new TextEncoder().encode(text)),
      close: () => controller.close(),
      cancel,
    };
  }

  it('returns the promise and response of the original fetch', async () => {
    const { response } = streamingResponse();
    const promise = Promise.resolve(response);
    const { win, requests } = recordFetch(() => promise);

    const result = win.fetch('https://example.com/');
    expect(result).toBe(promise);
    expect(await result).toBe(response);
    expect(requests).toEqual([]); // the body is still being read
  });

  it('records the status, timing and body once the response has ended', async () => {
    const { response, send, close } = streamingResponse();
    const { win, requests } = recordFetch(() => Promise.resolve(response));

    const res = await win.fetch('https://example.com/');
    send('a');
    send('€');
    close();
    expect(await res.text()).toBe('a€');
    await vi.waitFor(() => expect(requests).toHaveLength(1));

    const [request] = requests;
    expect(request).toMatchObject({
      name: 'https://example.com/',
      initiatorType: 'fetch',
      status: 200,
      responseBody: 'a€',
    });
    const { startTime = NaN, endTime = NaN } = request;
    expect(endTime).toBeGreaterThan(startTime);
    expect(request.duration).toBe(endTime - startTime);
  });

  it('stops reading long responses, and lets the page read all of them', async () => {
    const { response, send, close } = streamingResponse();
    const { win, requests } = recordFetch(() => Promise.resolve(response));

    const res = await win.fetch('https://example.com/');
    send('x'.repeat(1_500_000));
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0].responseBody).toHaveLength(
      1_000_000 + '[rrweb/network] Truncated body'.length,
    );

    send('y');
    close();
    expect(await res.text()).toHaveLength(1_500_001);
  });

  it('stops reading responses that stay open, so that they can be cancelled', async () => {
    vi.useFakeTimers();
    const { response, send, cancel } = streamingResponse();
    const { win, requests } = recordFetch(() => Promise.resolve(response));

    const res = await win.fetch('https://example.com/');
    send('start');
    void res.body?.cancel();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(cancel).toHaveBeenCalled();
    expect(requests[0].responseBody).toBe(
      'start[rrweb/network] Truncated body',
    );
  });

  it('does not read event streams', async () => {
    const { response } = streamingResponse({
      'content-type': 'text/event-stream; charset=utf-8',
    });
    const { win, requests } = recordFetch(() => Promise.resolve(response));

    await win.fetch('https://example.com/');
    await flushMicrotasks();
    expect(requests[0].status).toBe(200);
    expect(requests[0].responseBody).toBeUndefined();
  });

  it('records failed requests and leaves the error to the page', async () => {
    const error = new TypeError('Failed to fetch');
    const { win, requests } = recordFetch(() => Promise.reject(error));

    await expect(win.fetch('https://example.com/')).rejects.toBe(error);
    await flushMicrotasks();
    expect(requests).toMatchObject([
      { name: 'https://example.com/', method: 'GET' },
    ]);
  });

  it('records nothing after it was stopped', async () => {
    const { win, requests, stop } = recordFetch(() =>
      Promise.resolve(new Response('ok')),
    );
    const response = win.fetch('https://example.com/');
    stop();
    await response;
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(requests).toEqual([]);
  });

  it('leaves credentials out of recorded URLs', () => {
    const events: NetworkData[] = [];
    const url = 'https://user:pass@example.com/a@b';
    const plugin = getRecordNetworkPlugin({ recordInitialRequests: true });
    plugin.observer(
      (data: NetworkData) => events.push(data),
      createMockWindow({
        initialEntries: [createPerformanceEntry(url, 'img' as 'fetch')],
      }),
      plugin.options,
    );
    expect(events[0].requests[0].name).toBe('https://example.com/a@b');
  });
});
