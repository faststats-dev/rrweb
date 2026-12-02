import type { MutationBufferParam } from '../types';
import type {
  listenerHandler,
  mutationCallBack,
  scrollCallback,
  SamplingStrategy,
} from '@faststats-internal/rrweb-types';
import {
  initMutationObserver,
  initScrollObserver,
  initAdoptedStyleSheetObserver,
} from './observer';
import { inDom } from '../utils';
import type { Mirror } from '@faststats-internal/rrweb-snapshot';
import { isNativeShadowDom } from '@faststats-internal/rrweb-snapshot';
import * as dom from '@faststats-internal/rrweb-utils';

type BypassOptions = Omit<
  MutationBufferParam,
  'doc' | 'mutationCb' | 'mirror' | 'shadowDomManager'
> & {
  sampling: SamplingStrategy;
};

export type ShadowDomManager = ReturnType<typeof createShadowDomManager>;

export function createShadowDomManager({
  mutationCb,
  scrollCb,
  bypassOptions,
  mirror,
}: {
  mutationCb: mutationCallBack;
  scrollCb: scrollCallback;
  bypassOptions: BypassOptions;
  mirror: Mirror;
}) {
  /** Observed shadow roots and the handlers that stop observing them. */
  let shadowDoms = new Map<ShadowRoot, listenerHandler[]>();
  let restoreHandlers: listenerHandler[] = [];
  const { stylesheetManager } = bypassOptions;

  const addShadowRoot = (shadowRoot: ShadowRoot, doc: Document) => {
    if (!isNativeShadowDom(shadowRoot)) return;
    if (shadowDoms.has(shadowRoot)) return;
    const handlers: listenerHandler[] = [];
    shadowDoms.set(shadowRoot, handlers);
    handlers.push(
      initMutationObserver(
        {
          ...bypassOptions,
          doc,
          mutationCb,
          mirror,
          shadowDomManager: manager,
        },
        shadowRoot,
      ),
    );
    handlers.push(
      initScrollObserver({
        ...bypassOptions,
        scrollCb,
        // https://gist.github.com/praveenpuglia/0832da687ed5a5d7a0907046c9ef1813
        // scroll is not allowed to pass the boundary, so we need to listen the shadow document
        doc: shadowRoot as unknown as Document,
        mirror,
      }),
    );
    // Defer this to avoid adoptedStyleSheet events being created before the full snapshot is created or attachShadow action is recorded.
    setTimeout(() => {
      // The shadow root was released, or the manager reset, in the meantime.
      if (shadowDoms.get(shadowRoot) !== handlers) return;
      if (
        shadowRoot.adoptedStyleSheets &&
        shadowRoot.adoptedStyleSheets.length > 0
      )
        stylesheetManager.adoptStyleSheets(
          shadowRoot.adoptedStyleSheets,
          mirror.getId(dom.host(shadowRoot)),
        );
      handlers.push(
        initAdoptedStyleSheetObserver(
          { mirror, stylesheetManager },
          shadowRoot,
        ),
      );
    }, 0);
  };

  /**
   * Patch 'attachShadow' to observe newly added shadow doms.
   */
  const patchAttachShadow = (
    element: {
      prototype: Element;
    },
    doc: Document,
  ) => {
    restoreHandlers.push(
      dom.patch(
        element.prototype,
        'attachShadow',
        function (original: (init: ShadowRootInit) => ShadowRoot) {
          return function (this: Element, option: ShadowRootInit) {
            const sRoot = original.call(this, option);
            // For the shadow dom elements in the document, monitor their dom mutations.
            // For shadow dom elements that aren't in the document yet,
            // we start monitoring them once their shadow dom host is appended to the document.
            const shadowRootEl = dom.shadowRoot(this);
            if (shadowRootEl && inDom(this)) addShadowRoot(shadowRootEl, doc);
            return sRoot;
          };
        },
      ),
    );
  };

  const removeShadowRootsIn = (n: Node) => {
    if (shadowDoms.size === 0) return;
    const shadowRoot = dom.shadowRoot(n);
    if (shadowRoot) {
      const handlers = shadowDoms.get(shadowRoot);
      if (handlers) {
        shadowDoms.delete(shadowRoot);
        handlers.forEach(runHandler);
      }
      removeShadowRootsIn(shadowRoot);
    }
    dom.childNodes(n).forEach(removeShadowRootsIn);
  };

  const reset = () => {
    restoreHandlers.forEach(runHandler);
    restoreHandlers = [];
    const released = shadowDoms;
    shadowDoms = new Map();
    released.forEach((handlers) => handlers.forEach(runHandler));
  };

  const manager = {
    init() {
      reset();
      // Patch 'attachShadow' to observe newly added shadow doms.
      patchAttachShadow(Element, document);
    },
    addShadowRoot,
    removeShadowRootsIn,
    /**
     * Monkey patch 'attachShadow' of an IFrameElement to observe newly added shadow doms.
     */
    observeAttachShadow(iframeElement: HTMLIFrameElement) {
      if (!iframeElement.contentWindow || !iframeElement.contentDocument)
        return;

      patchAttachShadow(
        (
          iframeElement.contentWindow as Window & {
            Element: { prototype: Element };
          }
        ).Element,
        iframeElement.contentDocument,
      );
    },
    reset,
  };
  manager.init();
  return manager;
}

function runHandler(handler: listenerHandler) {
  try {
    handler();
  } catch (e) {
    //
  }
}
