import type { Mirror } from '@faststats-internal/rrweb-snapshot';
import { genId } from '@faststats-internal/rrweb-snapshot';
import type { CrossOriginIframeMessageEvent } from '../types';
import createCrossOriginIframeMirror from './cross-origin-iframe-mirror';
import {
  EventType,
  NodeType,
  IncrementalSource,
} from '@faststats-internal/rrweb-types';
import type {
  eventWithTime,
  eventWithoutTime,
  serializedNodeWithId,
  mutationCallBack,
  listenerHandler,
  IWindow,
  ICrossOriginIframeMirror,
} from '@faststats-internal/rrweb-types';
import type { StylesheetManager } from './stylesheet-manager';
import { on } from '../utils';

export type IframeManager = ReturnType<typeof createIframeManager>;

export function createIframeManager({
  mirror,
  mutationCb,
  stylesheetManager,
  recordCrossOriginIframes,
  wrappedEmit,
}: {
  mirror: Mirror;
  mutationCb: mutationCallBack;
  stylesheetManager: StylesheetManager;
  recordCrossOriginIframes: boolean;
  wrappedEmit: (e: eventWithoutTime, isCheckout?: boolean) => void;
}) {
  const crossOriginIframeMap = new WeakMap<
    MessageEventSource,
    HTMLIFrameElement
  >();
  const crossOriginIframeMirror = createCrossOriginIframeMirror(genId);
  const crossOriginIframeStyleMirror = createCrossOriginIframeMirror(
    stylesheetManager.styleMirror.generateId.bind(
      stylesheetManager.styleMirror,
    ),
  );
  const crossOriginIframeRootIdMap = new WeakMap<HTMLIFrameElement, number>();
  let loadListener: ((iframeEl: HTMLIFrameElement) => unknown) | undefined;
  let unloadListener: ((doc: Document) => unknown) | undefined;
  // Windows of attached same-origin iframes, with the handler that stops listening to them.
  const attachedWindows = new Map<Window, listenerHandler>();

  // One handler for all windows, so that attaching an iframe again (e.g. on every full snapshot) doesn't add another.
  const messageHandler = (message: Event) => {
    const { data, origin, source } = message as CrossOriginIframeMessageEvent;
    if (
      data?.type !== 'rrweb' ||
      // To filter out the rrweb messages which are forwarded by some sites.
      origin !== data.origin ||
      !source
    )
      return;

    const iframeEl = crossOriginIframeMap.get(source);
    if (!iframeEl) return;

    const transformedEvent = transformCrossOriginEvent(iframeEl, data.event);

    if (transformedEvent) wrappedEmit(transformedEvent, data.isCheckout);
  };

  if (recordCrossOriginIframes) {
    window.addEventListener('message', messageHandler);
  }

  function watchIframeWindow(iframeEl: HTMLIFrameElement) {
    const win = iframeEl.contentWindow as IWindow | null;
    if (!win || attachedWindows.has(win)) return;
    const handlers: listenerHandler[] = [];
    const stop = () => {
      attachedWindows.delete(win);
      handlers.forEach((handler) => {
        try {
          handler();
        } catch {
          // the iframe may have navigated to a cross-origin page by now
        }
      });
    };
    attachedWindows.set(win, stop);

    // Receive messages (events) coming from cross-origin iframes that are nested in this same-origin iframe.
    if (recordCrossOriginIframes) {
      handlers.push(on('message', messageHandler, win));
    }
    handlers.push(
      on(
        'pagehide',
        (event) => {
          // A persisted page is kept in the back/forward cache and may be shown again.
          if ((event as PageTransitionEvent).persisted) return;
          const doc = win.document;
          stop();
          unloadListener?.(doc);
        },
        win,
      ),
    );
  }

  /** The mutation event that attaches `node` as the document of `iframeEl`. */
  const attachIframeEvent = (
    iframeEl: HTMLIFrameElement,
    node: serializedNodeWithId,
  ) => ({
    adds: [
      {
        parentId: mirror.getId(iframeEl),
        nextId: null,
        node,
      },
    ],
    removes: [],
    texts: [],
    attributes: [],
    isAttachIframe: true as const,
  });

  /** Replaces the ids in the given keys of `obj` with ids of this recording. */
  function replace<T extends Record<string, unknown>>(
    iframeMirror: ICrossOriginIframeMirror,
    obj: T,
    iframeEl: HTMLIFrameElement,
    keys: Array<keyof T>,
  ): T {
    for (const key of keys) {
      const value = obj[key];
      if (Array.isArray(value)) {
        obj[key] = iframeMirror.getIds(
          iframeEl,
          value as number[],
        ) as T[keyof T];
      } else if (typeof value === 'number') {
        obj[key] = iframeMirror.getId(iframeEl, value) as T[keyof T];
      }
    }
    return obj;
  }

  const replaceIds = <T extends Record<string, unknown>>(
    obj: T,
    iframeEl: HTMLIFrameElement,
    keys: Array<keyof T>,
  ): T => replace(crossOriginIframeMirror, obj, iframeEl, keys);

  const replaceStyleIds = <T extends Record<string, unknown>>(
    obj: T,
    iframeEl: HTMLIFrameElement,
    keys: Array<keyof T>,
  ): T => replace(crossOriginIframeStyleMirror, obj, iframeEl, keys);

  function replaceIdOnNode(
    node: serializedNodeWithId,
    iframeEl: HTMLIFrameElement,
  ) {
    replaceIds(node, iframeEl, ['id', 'rootId']);
    if ('childNodes' in node) {
      node.childNodes.forEach((child) => replaceIdOnNode(child, iframeEl));
    }
  }

  function patchRootIdOnNode(node: serializedNodeWithId, rootId: number) {
    if (node.type !== NodeType.Document && !node.rootId) node.rootId = rootId;
    if ('childNodes' in node) {
      node.childNodes.forEach((child) => patchRootIdOnNode(child, rootId));
    }
  }

  function transformCrossOriginEvent(
    iframeEl: HTMLIFrameElement,
    e: eventWithTime,
  ): eventWithTime | false {
    switch (e.type) {
      case EventType.FullSnapshot: {
        crossOriginIframeMirror.reset(iframeEl);
        crossOriginIframeStyleMirror.reset(iframeEl);
        /**
         * Replaces the original id of the iframe with a new set of unique ids
         */
        replaceIdOnNode(e.data.node, iframeEl);
        const rootId = e.data.node.id;
        crossOriginIframeRootIdMap.set(iframeEl, rootId);
        patchRootIdOnNode(e.data.node, rootId);
        return {
          timestamp: e.timestamp,
          type: EventType.IncrementalSnapshot,
          data: {
            source: IncrementalSource.Mutation,
            ...attachIframeEvent(iframeEl, e.data.node),
          },
        };
      }
      case EventType.Meta:
      case EventType.Load:
      case EventType.DomContentLoaded: {
        return false;
      }
      case EventType.Annotation:
      case EventType.Plugin: {
        return e;
      }
      case EventType.Custom: {
        replaceIds(
          e.data.payload as {
            id?: unknown;
            parentId?: unknown;
            previousId?: unknown;
            nextId?: unknown;
          },
          iframeEl,
          ['id', 'parentId', 'previousId', 'nextId'],
        );
        return e;
      }
      case EventType.IncrementalSnapshot: {
        switch (e.data.source) {
          case IncrementalSource.Mutation: {
            e.data.adds.forEach((n) => {
              replaceIds(n, iframeEl, ['parentId', 'nextId', 'previousId']);
              replaceIdOnNode(n.node, iframeEl);
              const rootId = crossOriginIframeRootIdMap.get(iframeEl);
              rootId && patchRootIdOnNode(n.node, rootId);
            });
            e.data.removes.forEach((n) => {
              replaceIds(n, iframeEl, ['parentId', 'id']);
            });
            e.data.attributes.forEach((n) => {
              replaceIds(n, iframeEl, ['id']);
            });
            e.data.texts.forEach((n) => {
              replaceIds(n, iframeEl, ['id']);
            });
            return e;
          }
          case IncrementalSource.Drag:
          case IncrementalSource.TouchMove:
          case IncrementalSource.MouseMove: {
            e.data.positions.forEach((p) => {
              replaceIds(p, iframeEl, ['id']);
            });
            return e;
          }
          case IncrementalSource.ViewportResize: {
            // can safely ignore these events
            return false;
          }
          case IncrementalSource.MediaInteraction:
          case IncrementalSource.MouseInteraction:
          case IncrementalSource.Scroll:
          case IncrementalSource.CanvasMutation:
          case IncrementalSource.Input: {
            replaceIds(e.data, iframeEl, ['id']);
            return e;
          }
          case IncrementalSource.StyleSheetRule:
          case IncrementalSource.StyleDeclaration: {
            replaceIds(e.data, iframeEl, ['id']);
            replaceStyleIds(e.data, iframeEl, ['styleId']);
            return e;
          }
          case IncrementalSource.Font: {
            // fine as-is no modification needed
            return e;
          }
          case IncrementalSource.Selection: {
            e.data.ranges.forEach((range) => {
              replaceIds(range, iframeEl, ['start', 'end']);
            });
            return e;
          }
          case IncrementalSource.AdoptedStyleSheet: {
            replaceIds(e.data, iframeEl, ['id']);
            replaceStyleIds(e.data, iframeEl, ['styleIds']);
            e.data.styles?.forEach((style) => {
              replaceStyleIds(style, iframeEl, ['styleId']);
            });
            return e;
          }
        }
      }
    }
    return false;
  }

  return {
    crossOriginIframeMirror,
    crossOriginIframeStyleMirror,

    addIframe(iframeEl: HTMLIFrameElement) {
      if (iframeEl.contentWindow)
        crossOriginIframeMap.set(iframeEl.contentWindow, iframeEl);
    },

    addLoadListener(cb: (iframeEl: HTMLIFrameElement) => unknown) {
      loadListener = cb;
    },

    addUnloadListener(cb: (doc: Document) => unknown) {
      unloadListener = cb;
    },

    attachIframe(iframeEl: HTMLIFrameElement, childSn: serializedNodeWithId) {
      mutationCb(attachIframeEvent(iframeEl, childSn));

      watchIframeWindow(iframeEl);

      loadListener?.(iframeEl);

      const adopted = iframeEl.contentDocument?.adoptedStyleSheets;
      if (adopted && adopted.length > 0)
        stylesheetManager.adoptStyleSheets(
          adopted,
          mirror.getId(iframeEl.contentDocument),
        );
    },

    destroy() {
      window.removeEventListener('message', messageHandler);
      attachedWindows.forEach((stop) => stop());
    },
  };
}
