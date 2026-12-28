import type {
  listenerHandler,
  RecordPlugin,
  IWindow,
  NetworkBody,
  NetworkData,
  NetworkHeaders,
  NetworkInitiatorType,
  NetworkRecordOptions,
  NetworkRequest,
} from '@faststats-internal/rrweb-types';
import { overrideFunction } from '@faststats-internal/rrweb-utils';

export type {
  NetworkBody,
  NetworkData,
  NetworkHeaders,
  NetworkInitiatorType,
  NetworkRecordOptions,
  NetworkRequest,
} from '@faststats-internal/rrweb-types';

const defaultNetworkOptions: NetworkRecordOptions = {
  initiatorTypes: [
    'audio',
    'beacon',
    'body',
    'css',
    'early-hint',
    'embed',
    'fetch',
    'frame',
    'iframe',
    'icon',
    'image',
    'img',
    'input',
    'link',
    'navigation',
    'object',
    'ping',
    'script',
    'track',
    'video',
    'xmlhttprequest',
  ],
  transformRequestFn: (request) => request,
  recordHeaders: false,
  recordBody: false,
  recordInitialRequests: false,
};

type networkCallback = (data: NetworkData) => void;
type NetworkOptions = Required<NetworkRecordOptions>;

type ObservedPerformanceEntry = (
  | PerformanceNavigationTiming
  | PerformanceResourceTiming
) & {
  responseStatus?: number;
};

// Reading a response ends at these limits, as some are endless streams.
const MAX_RESPONSE_LENGTH = 1_000_000;
const MAX_RESPONSE_TIME = 10_000;

function initPerformanceObserver(
  cb: networkCallback,
  win: IWindow,
  options: NetworkOptions,
): listenerHandler {
  const toRequests = (entries: PerformanceEntryList): NetworkRequest[] =>
    (entries as ObservedPerformanceEntry[])
      .filter(({ entryType }) => /^(navigation|resource)$/.test(entryType))
      .map((entry) => ({
        initiatorType:
          entry.entryType === 'navigation'
            ? 'navigation'
            : (entry.initiatorType as NetworkInitiatorType),
        status: entry.responseStatus,
        startTime: entry.startTime,
        endTime: entry.responseEnd,
        duration: entry.duration,
        entryType: entry.entryType,
        name: entry.name,
      }))
      .filter(({ initiatorType }) =>
        options.initiatorTypes.includes(initiatorType),
      );

  if (options.recordInitialRequests) {
    cb({
      requests: toRequests(win.performance.getEntries()),
      isInitial: true,
    });
  }
  const observer = new win.PerformanceObserver((entries) => {
    let requests = toRequests(entries.getEntries());
    // The observers of XMLHttpRequest and fetch record these.
    if (options.recordBody || options.recordHeaders)
      requests = requests.filter(
        ({ initiatorType }) =>
          initiatorType !== 'xmlhttprequest' && initiatorType !== 'fetch',
      );
    cb({ requests });
  });
  observer.observe({ entryTypes: ['navigation', 'resource'] });
  return () => observer.disconnect();
}

function shouldRecordHeaders(
  type: 'request' | 'response',
  { recordHeaders }: NetworkOptions,
): boolean {
  return typeof recordHeaders === 'object'
    ? recordHeaders[type]
    : recordHeaders;
}

function contentTypeOf(headers: NetworkHeaders): string {
  const name = Object.keys(headers).find(
    (key) => key.toLowerCase() === 'content-type',
  );
  return name ? headers[name] : '';
}

function shouldRecordBody(
  type: 'request' | 'response',
  { recordBody }: NetworkOptions,
  headers: NetworkHeaders,
  url: string,
): boolean {
  if (url.startsWith('blob:')) return false;
  const types =
    typeof recordBody === 'object' && !Array.isArray(recordBody)
      ? recordBody[type]
      : recordBody;
  return Array.isArray(types)
    ? types.some((contentType) => contentTypeOf(headers).includes(contentType))
    : types;
}

function stringifyFormData(body: FormData) {
  const searchParams = new URLSearchParams();
  body.forEach((value, key) => {
    searchParams.append(key, value instanceof File ? value.name : value);
  });
  return searchParams.toString();
}

function readXhrBody(body: unknown): NetworkBody {
  if (body === undefined || body === null) return null;
  if (typeof body === 'string') return body;
  if (body instanceof URLSearchParams) return body.toString();
  if (body instanceof FormData) return stringifyFormData(body);
  if (body instanceof Document) return body.textContent;
  if (body instanceof Blob) {
    return `[rrweb/network] Cannot synchronously read body of type ${body.constructor.name}`;
  }
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) {
    return `[rrweb/network] Cannot read binary body`;
  }
  try {
    return JSON.stringify(body);
  } catch {
    return `[rrweb/network] Failed to stringify body`;
  }
}

function isRequest(value: unknown): value is Request {
  return Object.prototype.toString.call(value) === '[object Request]';
}

function isReadableStream(body: unknown): boolean {
  return Object.prototype.toString.call(body) === '[object ReadableStream]';
}

const failedToRead = (error: unknown) =>
  `[rrweb/network] Failed to read body: ${String(error)}`;

/**
 * Reads a copy of a response, up to a limit. Copies it before returning, so
 * that the page can use the response right away.
 */
async function readResponse(response: Response): Promise<NetworkBody> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const reader = response.clone().body?.getReader();
    if (!reader) return '';
    let text = '';
    let truncated = false;
    const truncate = () => {
      truncated = true;
      // Otherwise the browser keeps on buffering what the copy doesn't read.
      reader.cancel().catch(() => undefined);
    };
    timer = setTimeout(truncate, MAX_RESPONSE_TIME);
    const decoder = new TextDecoder();
    while (!truncated) {
      const { done, value } = await reader.read();
      text += decoder.decode(value, { stream: !done });
      if (done) break;
      if (text.length > MAX_RESPONSE_LENGTH) truncate();
    }
    return truncated
      ? `${text.slice(0, MAX_RESPONSE_LENGTH)}[rrweb/network] Truncated body`
      : text;
  } catch (error) {
    return failedToRead(error);
  } finally {
    clearTimeout(timer);
  }
}

function initXhrObserver(
  cb: networkCallback,
  win: IWindow,
  options: NetworkOptions,
): listenerHandler {
  const opened = new WeakMap<
    XMLHttpRequest,
    { method: string; name: string; headers: NetworkHeaders }
  >();
  const prototype = win.XMLHttpRequest.prototype;

  const restores = [
    overrideFunction(prototype, 'open', {
      apply(open, xhr: XMLHttpRequest, args) {
        // First, so that it throws its own error if the arguments are invalid.
        const result = Reflect.apply(open, xhr, args) as unknown;
        const [method, url] = args as [string, string | URL];
        opened.set(xhr, {
          method,
          name: new URL(url, win.document?.baseURI).href,
          headers: {},
        });
        return result;
      },
    }),
    overrideFunction(prototype, 'setRequestHeader', {
      apply(setRequestHeader, xhr: XMLHttpRequest, args) {
        const [header, value] = args as [string, string];
        const request = opened.get(xhr);
        if (request) request.headers[header] = value;
        return Reflect.apply(setRequestHeader, xhr, args) as unknown;
      },
    }),
    overrideFunction(prototype, 'send', {
      apply(send, xhr: XMLHttpRequest, args) {
        const request = opened.get(xhr);
        if (request) observe(xhr, request, args[0]);
        return Reflect.apply(send, xhr, args) as unknown;
      },
    }),
  ];

  function observe(
    xhr: XMLHttpRequest,
    {
      method,
      name,
      headers,
    }: { method: string; name: string; headers: NetworkHeaders },
    body: unknown,
  ) {
    const request: NetworkRequest = {
      name,
      method,
      initiatorType: 'xmlhttprequest',
      entryType: 'resource',
    };
    if (shouldRecordHeaders('request', options))
      request.requestHeaders = headers;
    if (shouldRecordBody('request', options, headers, name))
      request.requestBody = readXhrBody(body);
    const startTime = win.performance.now();

    const onReadyStateChange = () => {
      if (xhr.readyState !== xhr.DONE) return;
      // The page may use the same XMLHttpRequest for another request.
      xhr.removeEventListener('readystatechange', onReadyStateChange);
      const endTime = win.performance.now();
      const responseHeaders: NetworkHeaders = {};
      for (const line of xhr
        .getAllResponseHeaders()
        .trim()
        .split(/[\r\n]+/)) {
        const [header, ...value] = line.split(': ');
        if (header) responseHeaders[header] = value.join(': ');
      }
      if (shouldRecordHeaders('response', options))
        request.responseHeaders = responseHeaders;
      if (shouldRecordBody('response', options, responseHeaders, name))
        request.responseBody = readXhrBody(xhr.response);
      cb({
        requests: [
          {
            ...request,
            status: xhr.status,
            startTime,
            endTime,
            duration: endTime - startTime,
          },
        ],
      });
    };
    xhr.addEventListener('readystatechange', onReadyStateChange);
  }

  return () => restores.forEach((restore) => restore());
}

function initFetchObserver(
  cb: networkCallback,
  win: IWindow,
  options: NetworkOptions,
): listenerHandler {
  return overrideFunction(win, 'fetch', {
    // Returns the promise of the original, so that recording never delays it.
    apply(target, thisArg, args) {
      const [input, init] = args as Parameters<typeof fetch>;
      let req: Request;
      try {
        req = new Request(input, init);
      } catch {
        // Rejects with an error for the invalid arguments.
        return Reflect.apply(target, thisArg, args) as unknown;
      }
      const request: NetworkRequest = {
        name: req.url,
        method: req.method,
        initiatorType: 'fetch',
        entryType: 'resource',
      };
      const headersOf = ({ headers }: Request | Response) =>
        Object.fromEntries(headers.entries());
      const requestHeaders = headersOf(req);
      if (shouldRecordHeaders('request', options))
        request.requestHeaders = requestHeaders;
      const requestBody =
        !isReadableStream(init?.body) &&
        shouldRecordBody('request', options, requestHeaders, req.url)
          ? req.clone().text().catch(failedToRead)
          : undefined;

      const startTime = win.performance.now();
      const response = Reflect.apply(
        target,
        thisArg,
        // The body of a Request given as input has moved to `req`.
        isRequest(input) ? [req] : args,
      ) as Promise<Response>;

      const record = async (res?: Response) => {
        if (res) {
          request.status = res.status;
          const responseHeaders = headersOf(res);
          if (shouldRecordHeaders('response', options))
            request.responseHeaders = responseHeaders;
          if (
            shouldRecordBody('response', options, responseHeaders, req.url) &&
            // stays open for as long as the page listens
            !contentTypeOf(responseHeaders).includes('text/event-stream')
          )
            request.responseBody = await readResponse(res);
        }
        const endTime = win.performance.now();
        if (requestBody) request.requestBody = await requestBody;
        cb({
          requests: [
            { ...request, startTime, endTime, duration: endTime - startTime },
          ],
        });
      };
      Promise.resolve(response)
        .then(record, () => record())
        .catch(() => undefined);
      return response;
    },
  });
}

/** Removes the user name and password, if any. */
function withoutCredentials(url: string): string {
  if (!url.includes('@')) return url;
  try {
    const parsed = new URL(url);
    if (!parsed.username && !parsed.password) return url;
    parsed.username = '';
    parsed.password = '';
    return parsed.href;
  } catch {
    return url;
  }
}

function initNetworkObserver(
  callback: networkCallback,
  win: IWindow, // top window or in an iframe
  options: NetworkRecordOptions,
): listenerHandler {
  const networkOptions = {
    ...defaultNetworkOptions,
    ...options,
  } as NetworkOptions;
  const { initiatorTypes, recordBody, recordHeaders, transformRequestFn } =
    networkOptions;

  let stopped = false;
  const cb: networkCallback = (data) => {
    if (stopped) return;
    const requests = data.requests
      .map((request) =>
        transformRequestFn({
          ...request,
          name: withoutCredentials(request.name),
        }),
      )
      .filter(Boolean) as NetworkRequest[];

    if (requests.length > 0 || data.isInitial) {
      callback({ ...data, requests });
    }
  };
  const handlers = [initPerformanceObserver(cb, win, networkOptions)];
  if (recordHeaders || recordBody) {
    if (initiatorTypes.includes('xmlhttprequest'))
      handlers.push(initXhrObserver(cb, win, networkOptions));
    if (initiatorTypes.includes('fetch'))
      handlers.push(initFetchObserver(cb, win, networkOptions));
  }
  return () => {
    stopped = true;
    handlers.forEach((handler) => handler());
  };
}

export const PLUGIN_NAME = 'rrweb/network@1';

export const getRecordNetworkPlugin: (
  options?: NetworkRecordOptions,
) => RecordPlugin = (options) => ({
  name: PLUGIN_NAME,
  observer: initNetworkObserver,
  options: options,
});
