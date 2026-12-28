import type {
  throttleOptions,
  listenerHandler,
  blockClass,
  addedNodeMutation,
  DocumentDimension,
  IWindow,
  textMutation,
  IMirror,
} from '@faststats-internal/rrweb-types';
import type {
  IdMirror,
  SlimDOMOptions,
} from '@faststats-internal/rrweb-snapshot';
import {
  isShadowRoot,
  IGNORED_NODE,
  matchesClassOrSelector,
} from '@faststats-internal/rrweb-snapshot';
import type { RRNode, RRIFrameElement } from '@faststats-internal/rrweb-dom';
import * as dom from '@faststats-internal/rrweb-utils';
export { nowTimestamp } from '@faststats-internal/rrweb-utils';

/** The message of a caught error, or the error itself as text. */
export function errorMessage(error: unknown): string {
  return String((error as Error | null)?.message || error);
}

export function on<E extends Event>(
  type: string,
  fn: (event: E) => void,
  target: Document | IWindow = document,
): listenerHandler {
  const options = { capture: true, passive: true };
  const listener = fn as EventListener;
  target.addEventListener(type, listener, options);
  return () => target.removeEventListener(type, listener, options);
}

// copy from underscore and modified
export function throttle<T>(
  func: (arg: T) => void,
  wait: number,
  options: throttleOptions = {},
): (arg: T) => void {
  let timeout: ReturnType<typeof setTimeout> | null = null;
  let previous = 0;
  return function (this: unknown, arg: T) {
    const now = Date.now();
    const remaining = wait - (now - previous);
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-this-alias
    const context = this;
    if (remaining <= 0 || remaining > wait) {
      if (timeout) {
        clearTimeout(timeout);
        timeout = null;
      }
      previous = now;
      func.call(context, arg);
    } else if (!timeout && options.trailing !== false) {
      timeout = setTimeout(() => {
        previous = Date.now();
        timeout = null;
        func.call(context, arg);
      }, remaining);
    }
  };
}

const deferredTasks: (() => void)[] = [];
let deferredSince = 0;

function scheduleDeferredTasks() {
  deferredSince = Date.now();
  setTimeout(runDeferredTasks, 0);
}

function runDeferredTasks() {
  // Leave the main thread to the page now and then.
  const end = Date.now() + 8;
  let count = 0;
  try {
    while (count < deferredTasks.length && Date.now() < end)
      deferredTasks[count++]();
  } finally {
    // also go on after a task that throws
    deferredTasks.splice(0, count);
    if (deferredTasks.length) scheduleDeferredTasks();
  }
}

/**
 * Runs a task soon, in order with other tasks. Cheaper than a timer for each
 * task when there are many.
 */
export function defer(task: () => void) {
  if (
    deferredTasks.push(task) === 1 ||
    // Some pages clear all timers.
    Date.now() - deferredSince > 1000
  )
    scheduleDeferredTasks();
}

/**
 * Calls `callback` with the target after every use of the setter of `key`, until
 * the returned function is called.
 */
export function hookSetter<T extends object>(
  prototype: T,
  key: PropertyKey,
  callback: (target: T, value: unknown) => void,
): listenerHandler {
  const original = Object.getOwnPropertyDescriptor(prototype, key);
  let active = true;
  const restore = dom.overrideProperty(prototype, key, {
    set(this: T, value) {
      // put hooked setter into event loop to avoid of set latency
      if (active) defer(() => callback(this, value));
      original?.set?.call(this, value);
    },
  });
  return () => {
    active = false;
    restore();
  };
}

export function getWindowScroll(win: Window) {
  const doc = win.document;
  return {
    left: doc.scrollingElement?.scrollLeft ?? win.scrollX,
    top: doc.scrollingElement?.scrollTop ?? win.scrollY,
  };
}

export function getWindowHeight(): number {
  return (
    window.innerHeight ||
    (document.documentElement && document.documentElement.clientHeight) ||
    (document.body && document.body.clientHeight)
  );
}

export function getWindowWidth(): number {
  return (
    window.innerWidth ||
    (document.documentElement && document.documentElement.clientWidth) ||
    (document.body && document.body.clientWidth)
  );
}

/** Returns the node if it is an element, otherwise its parent element. */
export function closestElementOfNode(node: Node | null): HTMLElement | null {
  if (!node) return null;
  return node.nodeType === node.ELEMENT_NODE
    ? (node as HTMLElement)
    : dom.parentElement(node);
}

/**
 * Checks if the given element set to be blocked by rrweb
 * @param node - node to check
 * @param blockClass - class name to check
 * @param blockSelector - css selectors to check
 * @param checkAncestors - whether to search through parent nodes for the block class
 * @returns true/false if the node was blocked or not
 */
export function isBlocked(
  node: Node | null,
  blockClass: blockClass,
  blockSelector: string | null,
  checkAncestors: boolean,
): boolean {
  const el = closestElementOfNode(node);
  return (
    !!el &&
    matchesClassOrSelector(el, blockClass, blockSelector, checkAncestors)
  );
}

export function isIgnored(
  n: Node,
  mirror: IdMirror,
  slimDOMOptions: SlimDOMOptions,
): boolean {
  if ((n as Element).tagName === 'TITLE' && slimDOMOptions.headTitleMutations) {
    // we do this check here but not in rrweb-snapshot
    // to block mutations/animations on the title.
    // the headTitleMutations option isn't intended to block recording of the initial value
    return true;
  }
  // The main part of the slimDOM check happens in
  // rrweb-snapshot::serializeNodeWithId
  return mirror.getId(n) === IGNORED_NODE;
}

export function isAncestorRemoved(target: Node, mirror: IdMirror): boolean {
  if (isShadowRoot(target)) {
    return false;
  }
  const id = mirror.getId(target);
  if (!mirror.has(id)) {
    return true;
  }
  const parent = dom.parentNode(target);
  if (parent && parent.nodeType === target.DOCUMENT_NODE) {
    return false;
  }
  // if the root is not document, it means the node is not in the DOM tree anymore
  if (!parent) {
    return true;
  }
  return isAncestorRemoved(parent, mirror);
}

export function legacy_isTouchEvent(
  event: MouseEvent | TouchEvent | PointerEvent,
): event is TouchEvent {
  return Boolean((event as TouchEvent).changedTouches);
}

type ResolveTree = {
  value: addedNodeMutation;
  children: ResolveTree[];
  parent: ResolveTree | null;
};

export function queueToResolveTrees(queue: addedNodeMutation[]): ResolveTree[] {
  const queueNodeMap: Record<number, ResolveTree> = {};
  const putIntoMap = (
    m: addedNodeMutation,
    parent: ResolveTree | null,
  ): ResolveTree => {
    const nodeInTree: ResolveTree = {
      value: m,
      parent,
      children: [],
    };
    queueNodeMap[m.node.id] = nodeInTree;
    return nodeInTree;
  };

  const queueNodeTrees: ResolveTree[] = [];
  for (const mutation of queue) {
    const { nextId, parentId } = mutation;
    if (nextId && nextId in queueNodeMap) {
      const nextInTree = queueNodeMap[nextId];
      if (nextInTree.parent) {
        const idx = nextInTree.parent.children.indexOf(nextInTree);
        nextInTree.parent.children.splice(
          idx,
          0,
          putIntoMap(mutation, nextInTree.parent),
        );
      } else {
        const idx = queueNodeTrees.indexOf(nextInTree);
        queueNodeTrees.splice(idx, 0, putIntoMap(mutation, null));
      }
      continue;
    }
    if (parentId in queueNodeMap) {
      const parentInTree = queueNodeMap[parentId];
      parentInTree.children.push(putIntoMap(mutation, parentInTree));
      continue;
    }
    queueNodeTrees.push(putIntoMap(mutation, null));
  }

  return queueNodeTrees;
}

export function iterateResolveTree(
  tree: ResolveTree,
  cb: (mutation: addedNodeMutation) => unknown,
) {
  cb(tree.value);
  /**
   * The resolve tree was designed to reflect the DOM layout,
   * but we need append next sibling first, so we do a reverse
   * loop here.
   */
  for (let i = tree.children.length - 1; i >= 0; i--) {
    iterateResolveTree(tree.children[i], cb);
  }
}

export type AppendedIframe = {
  mutationInQueue: addedNodeMutation;
  builtNode: HTMLIFrameElement | RRIFrameElement;
};

export function isSerializedIframe<TNode extends Node | RRNode>(
  n: TNode,
  mirror: IMirror<TNode>,
): boolean {
  return Boolean(n.nodeName === 'IFRAME' && mirror.getMeta(n));
}

export function getBaseDimension(
  node: Node,
  rootIframe: Node,
): DocumentDimension {
  const frameElement = node.ownerDocument?.defaultView?.frameElement;
  if (!frameElement || frameElement === rootIframe) {
    return {
      x: 0,
      y: 0,
      relativeScale: 1,
      absoluteScale: 1,
    };
  }

  const frameDimension = frameElement.getBoundingClientRect();
  const frameBaseDimension = getBaseDimension(frameElement, rootIframe);
  // the iframe element may have a scale transform
  const relativeScale = frameDimension.height / frameElement.clientHeight;
  return {
    x:
      frameDimension.x * frameBaseDimension.relativeScale +
      frameBaseDimension.x,
    y:
      frameDimension.y * frameBaseDimension.relativeScale +
      frameBaseDimension.y,
    relativeScale,
    absoluteScale: frameBaseDimension.absoluteScale * relativeScale,
  };
}

// Currently used on both record and replay side; should we separate into two functions?
// e.g. `n instanceof BaseRRNode` is avoided so the recorder bundle doesn't pull in rrdom
export function hasShadowRoot<T extends Node | RRNode>(
  n: T,
): n is T & { shadowRoot: ShadowRoot } {
  if (!n) return false;
  if ('RRNodeType' in n && 'shadowRoot' in n) {
    return Boolean(n.shadowRoot);
  }
  return Boolean(dom.shadowRoot(n as unknown as Element));
}

/**
 * Whether a node can contain children, i.e. is an Element, Document or
 * DocumentFragment which properly support appendChild or removeChild.
 * Duck typing against those methods won't work as they are in fact present
 * on leaf nodes, but throw a HierarchyRequestError/DOMException when used
 */
export function canContainChildren(node: Node | RRNode): boolean {
  return (
    node.nodeType === Node.ELEMENT_NODE ||
    node.nodeType === Node.DOCUMENT_NODE ||
    node.nodeType === Node.DOCUMENT_FRAGMENT_NODE
  );
}

/**
 * Traverses a CSSRuleList to find a nested rule at the given position.
 *
 * Returns null instead of throwing if the rule doesn't exist. This is important
 * because during replay:
 * - StyleDeclaration events may reference rules added dynamically that don't
 *   exist yet due to timing/ordering issues
 * - StyleSheetRule events that create rules may not have been processed yet
 * - Constructed/adopted stylesheets may not be fully synchronized
 *
 * @param rules - The CSSRuleList to traverse
 * @param position - Array of indices, e.g., [0, 1, 0] for rules[0].cssRules[1].cssRules[0]
 * @returns The nested rule, or null if not found
 */
export function getNestedRule(
  rules: CSSRuleList,
  position: number[],
): CSSGroupingRule | null {
  const rule = rules?.[position[0]] as CSSGroupingRule | null;
  if (!rule) {
    return null;
  }
  if (position.length === 1) {
    return rule;
  } else {
    return getNestedRule(rule.cssRules, position.slice(1));
  }
}

export function getPositionsAndIndex(nestedIndex: number[]) {
  const positions = [...nestedIndex];
  const index = positions.pop();
  return { positions, index };
}

/**
 * Returns the latest mutation in the queue for each node.
 * @param mutations - mutations The text mutations to filter.
 * @returns The filtered text mutations.
 */
export function uniqueTextMutations(mutations: textMutation[]): textMutation[] {
  const idSet = new Set<number>();
  const uniqueMutations: textMutation[] = [];

  for (let i = mutations.length; i--;) {
    const mutation = mutations[i];
    if (!idSet.has(mutation.id)) {
      uniqueMutations.push(mutation);
      idSet.add(mutation.id);
    }
  }

  return uniqueMutations;
}

export class StyleSheetMirror {
  private id = 1;
  private styleIDMap = new WeakMap<CSSStyleSheet, number>();

  getId(stylesheet: CSSStyleSheet): number {
    return this.styleIDMap.get(stylesheet) ?? -1;
  }

  has(stylesheet: CSSStyleSheet): boolean {
    return this.styleIDMap.has(stylesheet);
  }

  /**
   * @returns If the stylesheet is in the mirror, returns the id of the stylesheet. If not, return the new assigned id.
   */
  add(stylesheet: CSSStyleSheet): number {
    if (this.has(stylesheet)) return this.getId(stylesheet);
    const newId = this.generateId();
    this.styleIDMap.set(stylesheet, newId);
    return newId;
  }

  reset(): void {
    this.styleIDMap = new WeakMap();
    this.id = 1;
  }

  generateId(): number {
    return this.id++;
  }
}

/** Whether a node, other than a document, is in a document or a shadow root in one. */
export function inDom(n: Node): boolean {
  return dom.ownerDocument(n) !== null && dom.isConnected(n);
}
