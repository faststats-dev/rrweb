import {
  serializeNodeWithId,
  transformAttribute,
  IGNORED_NODE,
  ignoreAttribute,
  isShadowRoot,
  needMaskingText,
  maskInputValue,
  isNativeShadowDom,
  getInputType,
  canSeeIntoSrcdoc,
  toLowerCase,
} from '@faststats-internal/rrweb-snapshot';
import type { MutationBufferParam } from '../types';
import type {
  mutationRecord,
  attributeCursor,
  removedNodeMutation,
  addedNodeMutation,
} from '@faststats-internal/rrweb-types';
import {
  isBlocked,
  isAncestorRemoved,
  isIgnored,
  hasShadowRoot,
  isSerializedIframe,
  inDom,
  getShadowHost,
  closestElementOfNode,
} from '../utils';
import * as dom from '@faststats-internal/rrweb-utils';

const moveKey = (id: number, parentId: number) => `${id}@${parentId}`;

/** Buffers the records of a MutationObserver and emits them as mutation events. */
export type MutationBuffer = {
  freeze(): void;
  unfreeze(): void;
  isFrozen(): boolean;
  lock(): void;
  unlock(): void;
  processMutations: (mutations: mutationRecord[]) => void;
};

/**
 * controls behaviour of a MutationObserver
 */
export default function createMutationBuffer(
  options: MutationBufferParam,
): MutationBuffer {
  const {
    mutationCb,
    blockClass,
    blockSelector,
    maskTextClass,
    maskTextSelector,
    maskInputOptions,
    maskTextFn,
    maskInputFn,
    keepIframeSrcFn,
    slimDOMOptions,
    doc,
    mirror,
    iframeManager,
    stylesheetManager,
    shadowDomManager,
    processedNodeManager,
  } = options;

  let frozen = false;
  let locked = false;

  /** The latest text of each node whose text changed, in order of first change. */
  let texts = new Map<Node, string | null>();
  let attributes: attributeCursor[] = [];
  let attributeMap = new WeakMap<Node, attributeCursor>();
  let removes: removedNodeMutation[] = [];
  let mapRemoves: Node[] = [];

  let movedMap: Record<string, true> = {};

  /**
   * the browser MutationObserver emits multiple mutations after
   * a delay for performance reasons, making tracing added nodes hard
   * in our `processMutations` callback function.
   * For example, if we append an element el_1 into body, and then append
   * another element el_2 into el_1, these two mutations may be passed to the
   * callback function together when the two operations were done.
   * Generally we need to trace child nodes of newly added nodes, but in this
   * case if we count el_2 as el_1's child node in the first mutation record,
   * then we will count el_2 again in the second mutation record which was
   * duplicated.
   * To avoid of duplicate counting added nodes, we use a Set to store
   * added nodes and its child nodes during iterate mutation records. Then
   * collect added nodes from the Set which have no duplicate copy. But
   * this also causes newly added nodes will not be serialized with id ASAP,
   * which means all the id related calculation should be lazy too.
   */
  let addedSet = new Set<Node>();
  let movedSet = new Set<Node>();
  let droppedSet = new Set<Node>();
  let removesSubTreeCache = new Set<Node>();

  const emit = () => {
    if (frozen || locked) {
      return;
    }

    // delay any modification of the mirror until this function
    // so that the mirror for takeFullSnapshot doesn't get mutated while it's event is being processed

    const adds: addedNodeMutation[] = [];
    const addedIds = new Set<number>();

    for (const n of mapRemoves) {
      mirror.removeNodeFromMap(n);
    }
    mapRemoves = [];

    for (const n of movedSet) {
      const parentNode = dom.parentNode(n);
      if (
        removesSubTreeCache.has(parentNode as Node) &&
        !movedSet.has(parentNode as Node)
      ) {
        continue;
      }
      addedSet.add(n);
    }

    let n: Node | null = null;
    let parentNode: Node | null = null;
    let parentId = -1;
    let nextSibling: Node | null = null;
    let ancestorBad = false;
    const missingParents = new Set<Node>();
    const iter = addedSet.values();
    let curr = iter.next();
    while (addedSet.size) {
      if (n !== null && addedSet.has(dom.previousSibling(n) as Node)) {
        // reuse parentNode, parentId, ancestorBad
        nextSibling = n; // n is a good next sibling
        n = dom.previousSibling(n) as Node;
      } else {
        if (!addedSet.has(curr.value as Node)) {
          // having the `iter` here rather than picking directly from addedSet
          // ensures we don't get caught re-traversing 'tombstones' in the Set
          // (we reuse curr in multiple iterations until it's ancestors and nextSiblings are serialized)
          curr = iter.next();
        }
        n = curr.value as Node;

        // eslint-disable-next-line no-constant-condition
        while (true) {
          parentNode = dom.parentNode(n);
          if (addedSet.has(parentNode as Node)) {
            // start at top of added tree so as not to serialize children before their parents (parentId requirement)
            n = parentNode as Node;
            continue;
          }
          break;
        }

        if (missingParents.has(parentNode as Node)) {
          parentNode = null;
        } else if (parentNode) {
          // we have a new parentNode for a 'row' of DOM children
          // perf: we reuse these calculations across all child nodes

          if (!inDom(parentNode)) {
            ancestorBad = true;
          } else {
            ancestorBad =
              isSelfOrAncestorInSet(droppedSet, parentNode) ||
              removesSubTreeCache.has(parentNode);

            if (ancestorBad && isSelfOrAncestorInSet(movedSet, n)) {
              // not bad, just moved
              ancestorBad = false;
            }
          }

          if (addedSet.has(dom.lastChild(parentNode) as Node)) {
            // jump instead of crawling nextSibling to nextSibling
            n = dom.lastChild(parentNode) as Node;
            nextSibling = null;
          } else {
            // eslint-disable-next-line no-constant-condition
            while (true) {
              nextSibling = dom.nextSibling(n);
              if (addedSet.has(nextSibling as Node)) {
                // keep going as we can't serialize a node before it's next sibling (nextId requirement)
                n = nextSibling as Node;
                continue;
              }
              break;
            }
          }

          parentId = isShadowRoot(parentNode)
            ? mirror.getId(getShadowHost(n))
            : mirror.getId(parentNode);

          // If the node is the direct child of a shadow root, we treat the shadow host as its parent node.
          if (
            parentId === -1 &&
            parentNode.nodeType === Node.DOCUMENT_FRAGMENT_NODE
          ) {
            const shadowHost = dom.host(parentNode as ShadowRoot);
            parentId = mirror.getId(shadowHost);
          }
        }
      }

      addedSet.delete(n); // don't re-iterate

      if (!parentNode || parentId === -1) {
        missingParents.add(n); // ensure any added child nodes can also early-out
        continue;
      } else if (ancestorBad) {
        // it's possible we could unify missingParents and droppedSet
        // but would need to check the subtleties
        droppedSet.add(n);
        continue;
      }

      let cssCaptured = false;
      if (n.nodeType === Node.TEXT_NODE) {
        const parentTag = (parentNode as Element).tagName;
        if (parentTag === 'TEXTAREA') {
          // genTextAreaValueMutation already called via parent
          continue;
        } else if (parentTag === 'STYLE' && addedIds.has(parentId)) {
          // css content will be recorded via parent's _cssText attribute when
          // mutation adds entire <style> element
          cssCaptured = true;
        }
      }

      let nextId = nextSibling ? mirror.getId(nextSibling) : null;
      while (nextId === IGNORED_NODE) {
        nextSibling = nextSibling && dom.nextSibling(nextSibling);
        nextId = nextSibling && mirror.getId(nextSibling);
      }
      if (nextId === -1) {
        // sibling not included in addedNodes, but
        // no id as not yet serialized?
        console.warn(
          "Couldn't record new node. Couldn't find mirror id for nextSibling:",
          nextSibling,
        );
        n = null; // don't iterate to previousSibling as we haven't successful serialized this node
        continue;
      }
      const sn = serializeNodeWithId(n, {
        ...options,
        skipChild: true,
        newlyAddedElement: true,
        onSerialize: (currentN) => {
          if (isSerializedIframe(currentN, mirror)) {
            iframeManager.addIframe(currentN as HTMLIFrameElement);
          }
          if (hasShadowRoot(n as Node)) {
            // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
            shadowDomManager.addShadowRoot(dom.shadowRoot(n as Node)!, doc);
          }
        },
        onIframeLoad: (iframe, childSn) => {
          iframeManager.attachIframe(iframe, childSn);
          shadowDomManager.observeAttachShadow(iframe);
        },
        onStylesheetLoad: (_link, childSn) => {
          stylesheetManager.attachLinkElement(childSn);
        },
        cssCaptured,
      });
      if (sn) {
        adds.push({
          parentId,
          nextId,
          node: sn,
        });
        addedIds.add(sn.id);
      }
    }

    const payload = {
      texts: Array.from(texts, ([n, value]) => {
        const parent = dom.parentNode(n);
        if (parent && (parent as Element).tagName === 'TEXTAREA') {
          // the node is being ignored as it isn't in the mirror, so shift mutation to attributes on parent textarea
          genTextAreaValueMutation(parent as HTMLTextAreaElement);
        }
        return {
          id: mirror.getId(n),
          value,
        };
      })
        // no need to include them on added elements, as they have just been serialized with up to date attribubtes
        .filter((text) => !addedIds.has(text.id))
        // text mutation's id was not in the mirror map means the target node has been removed
        .filter((text) => mirror.has(text.id)),
      attributes: attributes
        .map((attribute) => {
          const { attributes } = attribute;
          if (typeof attributes.style === 'string') {
            const diffAsStr = JSON.stringify(attribute.styleDiff);
            const unchangedAsStr = JSON.stringify(attribute._unchangedStyles);
            // check if the style diff is actually shorter than the regular string based mutation
            // (which was the whole point of #464 'compact style mutation').
            if (diffAsStr.length < attributes.style.length) {
              // also: CSSOM fails badly when var() is present on shorthand properties, so only proceed with
              // the compact style mutation if these have all been accounted for
              if (
                (diffAsStr + unchangedAsStr).split('var(').length ===
                attributes.style.split('var(').length
              ) {
                attributes.style = attribute.styleDiff;
              }
            }
          }
          return {
            id: mirror.getId(attribute.node),
            attributes: attributes,
          };
        })
        // no need to include them on added elements, as they have just been serialized with up to date attribubtes
        .filter((attribute) => !addedIds.has(attribute.id))
        // attribute mutation's id was not in the mirror map means the target node has been removed
        .filter((attribute) => mirror.has(attribute.id)),
      removes,
      adds,
    };
    // reset, also when everything was filtered out, so that stale cursors
    // and the nodes they hold don't carry over to the next batch
    texts = new Map();
    attributes = [];
    attributeMap = new WeakMap<Node, attributeCursor>();
    removes = [];
    addedSet = new Set<Node>();
    movedSet = new Set<Node>();
    droppedSet = new Set<Node>();
    removesSubTreeCache = new Set<Node>();
    movedMap = {};

    // payload may be empty if the mutations happened in some blocked elements
    if (
      payload.texts.length ||
      payload.attributes.length ||
      payload.removes.length ||
      payload.adds.length
    ) {
      mutationCb(payload);
    }
  };

  /** Returns the attribute cursor of `node`, adding one if there is none. */
  const attributeCursorOf = (node: Node): attributeCursor => {
    let item = attributeMap.get(node);
    if (!item) {
      item = {
        node,
        attributes: {},
        styleDiff: {},
        _unchangedStyles: {},
      };
      attributes.push(item);
      attributeMap.set(node, item);
    }
    return item;
  };

  const genTextAreaValueMutation = (textarea: HTMLTextAreaElement) => {
    const value = Array.from(
      dom.childNodes(textarea),
      (cn) => dom.textContent(cn) || '',
    ).join('');
    attributeCursorOf(textarea).attributes.value = maskInputValue({
      element: textarea,
      maskInputOptions,
      tagName: textarea.tagName,
      type: getInputType(textarea),
      value,
      maskInputFn,
    });
  };

  const processMutation = (m: mutationRecord) => {
    if (isIgnored(m.target, mirror, slimDOMOptions)) {
      return;
    }
    switch (m.type) {
      case 'characterData': {
        const value = dom.textContent(m.target);

        if (
          !isBlocked(m.target, blockClass, blockSelector, false) &&
          value !== m.oldValue
        ) {
          // Each record of a node reads its current text, so later
          // records of the same node in this batch replace the entry.
          texts.set(
            m.target,
            needMaskingText(
              m.target,
              maskTextClass,
              maskTextSelector,
              true, // checkAncestors
            ) && value
              ? maskTextFn
                ? maskTextFn(value, closestElementOfNode(m.target))
                : value.replace(/[\S]/g, '*')
              : value,
          );
        }
        break;
      }
      case 'attributes': {
        const target = m.target as HTMLElement;
        const tagNameLower = toLowerCase(target.tagName);
        let attributeName = m.attributeName as string;
        let value = (m.target as HTMLElement).getAttribute(attributeName);

        if (attributeName === 'value') {
          const type = getInputType(target);

          value = maskInputValue({
            element: target,
            maskInputOptions,
            tagName: target.tagName,
            type,
            value,
            maskInputFn,
          });
        }
        if (
          isBlocked(m.target, blockClass, blockSelector, false) ||
          value === m.oldValue
        ) {
          return;
        }

        if (
          tagNameLower === 'iframe' &&
          (attributeName === 'srcdoc' || attributeName === 'src') &&
          canSeeIntoSrcdoc(target as HTMLIFrameElement)
        ) {
          // we record its document instead, with blocking and masking applied
          // the browser ignores src next to srcdoc, but replay would load it
          return;
        }
        if (
          tagNameLower === 'iframe' &&
          attributeName === 'srcdoc' &&
          value === null &&
          target.hasAttribute('src') &&
          (target as HTMLIFrameElement).contentDocument
        ) {
          // the browser loads src now, which we left out until here
          attributeName = 'src';
          value = (target as HTMLIFrameElement).src;
        }
        if (
          tagNameLower === 'iframe' &&
          attributeName === 'src' &&
          !keepIframeSrcFn(value as string)
        ) {
          if (!(target as HTMLIFrameElement).contentDocument) {
            // we can't record it directly as we can't see into it
            // preserve the src attribute so a decision can be taken at replay time
            attributeName = 'rr_src';
          } else {
            return;
          }
        }
        const item = attributeCursorOf(m.target);

        // Keep this property on inputs that used to be password inputs
        // This is used to ensure we do not unmask value when using e.g. a "Show password" type button
        if (
          attributeName === 'type' &&
          tagNameLower === 'input' &&
          (m.oldValue || '').toLowerCase() === 'password'
        ) {
          target.setAttribute('data-rr-is-password', 'true');
        }

        if (!ignoreAttribute(tagNameLower, attributeName, value)) {
          // overwrite attribute if the mutations was triggered in same time
          item.attributes[attributeName] = transformAttribute(
            doc,
            tagNameLower,
            toLowerCase(attributeName),
            value,
          );
          if (attributeName === 'style') {
            const old = doc.createElement('span');
            if (m.oldValue) {
              old.style.cssText = m.oldValue;
            }
            for (const pname of Array.from(target.style)) {
              const newValue = target.style.getPropertyValue(pname);
              const newPriority = target.style.getPropertyPriority(pname);
              if (
                newValue !== old.style.getPropertyValue(pname) ||
                newPriority !== old.style.getPropertyPriority(pname)
              ) {
                if (newPriority === '') {
                  item.styleDiff[pname] = newValue;
                } else {
                  item.styleDiff[pname] = [newValue, newPriority];
                }
              } else {
                // for checking
                item._unchangedStyles[pname] = [newValue, newPriority];
              }
            }
            for (const pname of Array.from(old.style)) {
              if (target.style.getPropertyValue(pname) === '') {
                // "if not set, returns the empty string"
                item.styleDiff[pname] = false; // delete
              }
            }
          } else if (attributeName === 'open' && target.tagName === 'DIALOG') {
            if (target.matches('dialog:modal')) {
              item.attributes['rr_open_mode'] = 'modal';
            } else {
              item.attributes['rr_open_mode'] = 'non-modal';
            }
          }
        }
        break;
      }
      case 'childList': {
        /**
         * Parent is blocked, ignore all child mutations
         */
        if (isBlocked(m.target, blockClass, blockSelector, true)) return;

        if ((m.target as Element).tagName === 'TEXTAREA') {
          // children would be ignored in genAdds as they aren't in the mirror
          genTextAreaValueMutation(m.target as HTMLTextAreaElement);
          return; // any removedNodes won't have been in mirror either
        }

        m.addedNodes.forEach((n) => genAdds(n, m.target));
        if (!m.removedNodes.length) break;
        const targetIsShadowRoot = isShadowRoot(m.target);
        const parentId = mirror.getId(
          targetIsShadowRoot ? dom.host(m.target) : m.target,
        );
        m.removedNodes.forEach((n) => {
          if (!inDom(n)) {
            shadowDomManager.removeShadowRootsIn(n);
          }
          const nodeId = mirror.getId(n);
          if (nodeId === -1 || isIgnored(n, mirror, slimDOMOptions)) {
            return;
          }
          // removed node has not been serialized yet, just remove it from the Set
          if (addedSet.has(n)) {
            deepDelete(addedSet, n);
            droppedSet.add(n);
          } else if (isAncestorRemoved(m.target, mirror)) {
            /**
             * If parent id was not in the mirror map any more, it
             * means the parent node has already been removed. So
             * the node is also removed which we do not need to track
             * and replay.
             */
          } else if (movedSet.has(n) && movedMap[moveKey(nodeId, parentId)]) {
            deepDelete(movedSet, n);
          } else {
            removes.push({
              parentId,
              id: nodeId,
              isShadow:
                targetIsShadowRoot && isNativeShadowDom(m.target)
                  ? true
                  : undefined,
            });
            processRemoves(n, removesSubTreeCache);
          }
          mapRemoves.push(n);
        });
        break;
      }
      default:
        break;
    }
  };

  /**
   * Make sure you check if `n`'s parent is blocked before calling this function
   * */
  const genAdds = (n: Node, target?: Node) => {
    // this node was already recorded in other buffer, ignore it
    if (processedNodeManager.inOtherBuffer(n, buffer)) return;

    // if n is added to set, there is no need to travel it and its' children again
    if (addedSet.has(n) || movedSet.has(n)) return;

    if (mirror.hasNode(n)) {
      if (isIgnored(n, mirror, slimDOMOptions)) {
        return;
      }
      movedSet.add(n);
      let targetId: number | null = null;
      if (target && mirror.hasNode(target)) {
        targetId = mirror.getId(target);
      }
      if (targetId && targetId !== -1) {
        movedMap[moveKey(mirror.getId(n), targetId)] = true;
      }
    } else {
      addedSet.add(n);
      droppedSet.delete(n);
    }

    // if this node is blocked `serializeNode` will turn it into a placeholder element
    // but we have to remove it's children otherwise they will be added as placeholders too
    if (!isBlocked(n, blockClass, blockSelector, false)) {
      dom.childNodes(n).forEach((childN) => genAdds(childN));
      if (hasShadowRoot(n)) {
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        dom.childNodes(dom.shadowRoot(n)!).forEach((childN) => {
          processedNodeManager.add(childN, buffer);
          genAdds(childN, n);
        });
      }
    }
  };

  const buffer: MutationBuffer = {
    freeze() {
      frozen = true;
    },
    unfreeze() {
      frozen = false;
      emit();
    },
    isFrozen: () => frozen,
    lock() {
      locked = true;
    },
    unlock() {
      locked = false;
      emit();
    },
    processMutations(mutations) {
      mutations.forEach(processMutation); // adds mutations to the buffer
      emit(); // clears buffer if not locked/frozen
    },
  };
  return buffer;
}

/**
 * Some utils to handle the mutation observer DOM records.
 * It should be more clear to extend the native data structure
 * like Set and Map, but currently Typescript does not support
 * that.
 */
function deepDelete(addsSet: Set<Node>, n: Node) {
  addsSet.delete(n);
  dom.childNodes(n).forEach((childN) => deepDelete(addsSet, childN));
}

function processRemoves(n: Node, cache: Set<Node>) {
  const queue = [n];

  while (queue.length) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const next = queue.pop()!;
    if (cache.has(next)) continue;
    cache.add(next);
    dom.childNodes(next).forEach((n) => queue.push(n));
  }

  return;
}

function isSelfOrAncestorInSet(set: Set<Node>, n: Node): boolean {
  if (set.size === 0) return false;
  return _isSelfOrAncestorInSet(set, n);
}

function _isSelfOrAncestorInSet(set: Set<Node>, n: Node): boolean {
  if (set.has(n)) {
    return true;
  }
  const parent = dom.parentNode(n);
  if (!parent) {
    return false;
  }
  return _isSelfOrAncestorInSet(set, parent);
}
