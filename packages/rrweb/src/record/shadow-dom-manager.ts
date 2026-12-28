import type { MutationBufferParam, observerParam } from '../types';
import type { listenerHandler } from '@faststats-internal/rrweb-types';
import {
  initMutationObserver,
  initScrollObserver,
  initAdoptedStyleSheetObserver,
} from './observer';
import { isNativeShadowDom } from '@faststats-internal/rrweb-snapshot';
import * as dom from '@faststats-internal/rrweb-utils';

export type ShadowDomManager = ReturnType<typeof createShadowDomManager>;

export function createShadowDomManager(
  options: Omit<MutationBufferParam, 'doc' | 'shadowDomManager'> &
    Pick<observerParam, 'scrollCb' | 'sampling' | 'stylesheetManager'>,
) {
  const { mirror, stylesheetManager } = options;
  /** Observed shadow roots and the handlers that stop observing them. */
  let shadowDoms = new Map<ShadowRoot, listenerHandler[]>();
  const addShadowRoot = (shadowRoot: ShadowRoot) => {
    if (!isNativeShadowDom(shadowRoot) || shadowDoms.has(shadowRoot)) return;
    const handlers = [
      initMutationObserver(
        {
          ...options,
          doc: shadowRoot.ownerDocument,
          shadowDomManager: manager,
        },
        shadowRoot,
      ),
      initScrollObserver({
        ...options,
        // https://gist.github.com/praveenpuglia/0832da687ed5a5d7a0907046c9ef1813
        // scroll is not allowed to pass the boundary, so we need to listen the shadow document
        doc: shadowRoot as unknown as Document,
      }),
    ];
    shadowDoms.set(shadowRoot, handlers);
    // Defer this to avoid adoptedStyleSheet events being created before the full snapshot is created or attachShadow action is recorded.
    setTimeout(() => {
      // The shadow root was released, or the manager reset, in the meantime.
      if (shadowDoms.get(shadowRoot) !== handlers) return;
      stylesheetManager.adoptStyleSheets(
        shadowRoot.adoptedStyleSheets,
        mirror.getId(dom.host(shadowRoot)),
      );
      handlers.push(initAdoptedStyleSheetObserver(options, shadowRoot));
    }, 0);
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
    const released = shadowDoms;
    shadowDoms = new Map();
    released.forEach((handlers) => handlers.forEach(runHandler));
  };

  const manager = { addShadowRoot, removeShadowRootsIn, reset };
  return manager;
}

function runHandler(handler: listenerHandler) {
  try {
    handler();
  } catch (e) {
    //
  }
}
