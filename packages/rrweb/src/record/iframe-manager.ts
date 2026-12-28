import type { IdMirror } from '@faststats-internal/rrweb-snapshot';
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
  incrementalData,
  serializedNodeWithId,
  mutationCallBack,
  listenerHandler,
  IWindow,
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
  onAttach,
  onUnload,
}: {
  mirror: IdMirror;
  mutationCb: mutationCallBack;
  stylesheetManager: StylesheetManager;
  recordCrossOriginIframes: boolean;
  wrappedEmit: (e: eventWithoutTime, isCheckout?: boolean) => void;
  /** Called when the document of a same-origin iframe has been recorded. */
  onAttach: (iframeEl: HTMLIFrameElement) => void;
  /** Called when the document of a same-origin iframe is unloaded. */
  onUnload: (doc: Document) => void;
}) {
  const crossOriginIframeMap = new WeakMap<
    MessageEventSource,
    HTMLIFrameElement
  >();
  const crossOriginIframeMirror = createCrossOriginIframeMirror(genId);
  const crossOriginIframeStyleMirror = createCrossOriginIframeMirror(() =>
    stylesheetManager.styleMirror.generateId(),
  );
  const crossOriginIframeRootIdMap = new WeakMap<HTMLIFrameElement, number>();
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
          onUnload(doc);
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
  function replaceIds(
    iframeEl: HTMLIFrameElement,
    obj: object,
    keys: string[],
    iframeMirror = crossOriginIframeMirror,
  ) {
    const record = obj as Record<string, unknown>;
    for (const key of keys) {
      const value = record[key];
      if (Array.isArray(value)) {
        record[key] = iframeMirror.getIds(iframeEl, value as number[]);
      } else if (typeof value === 'number') {
        record[key] = iframeMirror.getId(iframeEl, value);
      }
    }
  }

  /** Replaces the ids of a tree and makes its nodes belong to `rootId`. */
  function adoptNode(
    iframeEl: HTMLIFrameElement,
    node: serializedNodeWithId,
    rootId: number | undefined,
  ) {
    replaceIds(iframeEl, node, ['id', 'rootId']);
    if (rootId && node.type !== NodeType.Document && !node.rootId)
      node.rootId = rootId;
    if ('childNodes' in node) {
      node.childNodes.forEach((child) => adoptNode(iframeEl, child, rootId));
    }
  }

  /** Returns the event as one of this recording, or false to drop it. */
  function transformCrossOriginEvent(
    iframeEl: HTMLIFrameElement,
    e: eventWithTime,
  ): eventWithTime | false {
    switch (e.type) {
      case EventType.FullSnapshot: {
        const { node } = e.data;
        crossOriginIframeMirror.reset(iframeEl);
        crossOriginIframeStyleMirror.reset(iframeEl);
        const rootId = crossOriginIframeMirror.getId(iframeEl, node.id);
        crossOriginIframeRootIdMap.set(iframeEl, rootId);
        adoptNode(iframeEl, node, rootId);
        return {
          timestamp: e.timestamp,
          type: EventType.IncrementalSnapshot,
          data: {
            source: IncrementalSource.Mutation,
            ...attachIframeEvent(iframeEl, node),
          },
        };
      }
      case EventType.Annotation:
      case EventType.Plugin:
        return e;
      case EventType.Custom:
        if (e.data.payload)
          replaceIds(iframeEl, e.data.payload, [
            'id',
            'parentId',
            'previousId',
            'nextId',
          ]);
        return e;
      case EventType.IncrementalSnapshot:
        return replaceIncrementalIds(iframeEl, e.data) && e;
      default:
        return false;
    }
  }

  /** Returns false if the data is of no use outside of the iframe. */
  function replaceIncrementalIds(
    iframeEl: HTMLIFrameElement,
    data: incrementalData,
  ): boolean {
    switch (data.source) {
      case IncrementalSource.Mutation: {
        const rootId = crossOriginIframeRootIdMap.get(iframeEl);
        data.adds.forEach((add) => {
          replaceIds(iframeEl, add, ['parentId', 'nextId', 'previousId']);
          adoptNode(iframeEl, add.node, rootId);
        });
        [...data.removes, ...data.attributes, ...data.texts].forEach((change) =>
          replaceIds(iframeEl, change, ['parentId', 'id']),
        );
        return true;
      }
      case IncrementalSource.Drag:
      case IncrementalSource.TouchMove:
      case IncrementalSource.MouseMove:
        data.positions.forEach((p) => replaceIds(iframeEl, p, ['id']));
        return true;
      case IncrementalSource.Selection:
        data.ranges.forEach((range) =>
          replaceIds(iframeEl, range, ['start', 'end']),
        );
        return true;
      case IncrementalSource.StyleSheetRule:
      case IncrementalSource.StyleDeclaration:
      case IncrementalSource.AdoptedStyleSheet:
        [data, ...(('styles' in data && data.styles) || [])].forEach((style) =>
          replaceIds(
            iframeEl,
            style,
            ['styleId', 'styleIds'],
            crossOriginIframeStyleMirror,
          ),
        );
      // falls through
      case IncrementalSource.MediaInteraction:
      case IncrementalSource.MouseInteraction:
      case IncrementalSource.Scroll:
      case IncrementalSource.CanvasMutation:
      case IncrementalSource.Input:
        replaceIds(iframeEl, data, ['id']);
        return true;
      case IncrementalSource.Font:
        return true;
      default:
        return false;
    }
  }

  return {
    crossOriginIframeMirror,
    crossOriginIframeStyleMirror,

    addIframe(iframeEl: HTMLIFrameElement) {
      if (iframeEl.contentWindow)
        crossOriginIframeMap.set(iframeEl.contentWindow, iframeEl);
    },

    attachIframe: (
      iframeEl: HTMLIFrameElement,
      childSn: serializedNodeWithId,
    ) => {
      mutationCb(attachIframeEvent(iframeEl, childSn));

      watchIframeWindow(iframeEl);

      onAttach(iframeEl);

      stylesheetManager.adoptStyleSheets(
        iframeEl.contentDocument?.adoptedStyleSheets,
        mirror.getId(iframeEl.contentDocument),
      );
    },

    destroy() {
      window.removeEventListener('message', messageHandler);
      attachedWindows.forEach((stop) => stop());
    },
  };
}
