import {
  serializeNodeWithId,
  transformAttribute,
  IGNORED_NODE,
  ignoreAttribute,
  isShadowRoot,
  maskText,
  needMaskingText,
  maskInputValue,
  isNativeShadowDom,
  canSeeIntoSrcdoc,
  toLowerCase,
} from '@faststats-internal/rrweb-snapshot';
import type { MutationBufferParam } from '../types';
import type {
  mutationRecord,
  attributeMutation,
  removedNodeMutation,
  addedNodeMutation,
  styleOMValue,
} from '@faststats-internal/rrweb-types';
import {
  isBlocked,
  isAncestorRemoved,
  isIgnored,
  inDom,
  closestElementOfNode,
} from '../utils';
import * as dom from '@faststats-internal/rrweb-utils';

type AttributeCursor = {
  attributes: attributeMutation['attributes'];
  styleDiff: styleOMValue;
  unchangedStyles: styleOMValue;
};

const moveKey = (id: number, parentId: number) => `${id}@${parentId}`;

/** Buffers the records of a MutationObserver and emits them as mutation events. */
export type MutationBuffer = {
  freeze(): void;
  unfreeze(): void;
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
    maskTextFn,
    keepIframeSrcFn,
    slimDOMOptions,
    doc,
    mirror,
    shadowDomManager,
    processedNodeManager,
  } = options;

  let frozen = false;
  let locked = false;

  /** The latest text of each node whose text changed, in order of first change. */
  const texts = new Map<Node, string | null>();
  const attributes = new Map<Node, AttributeCursor>();
  let removes: removedNodeMutation[] = [];
  const mapRemoves = new Set<Node>();
  /** The {@link moveKey}s of the moved nodes. */
  const moves = new Set<string>();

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
  const addedSet = new Set<Node>();
  const movedSet = new Set<Node>();
  const droppedSet = new Set<Node>();
  const removedTrees = new Set<Node>();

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
    mapRemoves.clear();

    for (const n of movedSet) {
      const parentNode = dom.parentNode(n);
      if (
        removedTrees.has(parentNode as Node) &&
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
      const previousSibling: Node | null = n && dom.previousSibling(n);
      if (previousSibling && addedSet.has(previousSibling)) {
        // reuse parentNode, parentId, ancestorBad
        nextSibling = n; // n is a good next sibling
        n = previousSibling;
      } else {
        if (!addedSet.has(curr.value as Node)) {
          // having the `iter` here rather than picking directly from addedSet
          // ensures we don't get caught re-traversing 'tombstones' in the Set
          // (we reuse curr in multiple iterations until it's ancestors and nextSiblings are serialized)
          curr = iter.next();
        }
        n = curr.value as Node;
        parentNode = dom.parentNode(n);
        while (parentNode && addedSet.has(parentNode)) {
          // start at top of added tree so as not to serialize children before their parents (parentId requirement)
          n = parentNode;
          parentNode = dom.parentNode(n);
        }

        if (parentNode && missingParents.has(parentNode)) {
          parentNode = null;
        } else if (parentNode) {
          // we have a new parentNode for a 'row' of DOM children
          // perf: we reuse these calculations across all child nodes
          ancestorBad =
            !inDom(parentNode) ||
            ((isSelfOrAncestorInSet(droppedSet, parentNode) ||
              removedTrees.has(parentNode)) &&
              // not bad if just moved
              !isSelfOrAncestorInSet(movedSet, n));

          const lastChild = dom.lastChild(parentNode);
          if (lastChild && addedSet.has(lastChild)) {
            // jump instead of crawling nextSibling to nextSibling
            n = lastChild;
            nextSibling = null;
          } else {
            nextSibling = dom.nextSibling(n);
            while (nextSibling && addedSet.has(nextSibling)) {
              // keep going as we can't serialize a node before it's next sibling (nextId requirement)
              n = nextSibling;
              nextSibling = dom.nextSibling(n);
            }
          }

          // If the node is the direct child of a shadow root, we treat the shadow host as its parent node.
          parentId = mirror.getId(
            parentNode.nodeType === Node.DOCUMENT_FRAGMENT_NODE
              ? dom.host(parentNode as ShadowRoot)
              : parentNode,
          );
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

    // Added elements have just been serialized with up to date texts and
    // attributes. A node that is not in the mirror has been removed.
    const isCurrent = ({ id }: { id: number }) =>
      !addedIds.has(id) && mirror.has(id);
    const payload = {
      texts: Array.from(texts, ([n, value]) => {
        const parent = dom.parentNode(n);
        if (parent && (parent as Element).tagName === 'TEXTAREA') {
          // the node is being ignored as it isn't in the mirror, so shift mutation to attributes on parent textarea
          genTextAreaValueMutation(parent as HTMLTextAreaElement);
        }
        return { id: mirror.getId(n), value };
      }).filter(isCurrent),
      attributes: Array.from(attributes, ([n, cursor]) => ({
        id: mirror.getId(n),
        attributes: compactStyle(cursor),
      })).filter(isCurrent),
      removes,
      adds,
    };
    // reset, also when everything was filtered out, so that stale cursors
    // and the nodes they hold don't carry over to the next batch
    removes = [];
    for (const collection of [
      texts,
      attributes,
      addedSet,
      movedSet,
      droppedSet,
      removedTrees,
      moves,
    ])
      collection.clear();

    // payload may be empty if the mutations happened in some blocked elements
    if (Object.values(payload).some((mutations) => mutations.length)) {
      mutationCb(payload);
    }
  };

  /** Returns the attribute cursor of `node`, adding one if there is none. */
  const attributeCursorOf = (node: Node): AttributeCursor => {
    let cursor = attributes.get(node);
    if (!cursor) {
      cursor = { attributes: {}, styleDiff: {}, unchangedStyles: {} };
      attributes.set(node, cursor);
    }
    return cursor;
  };

  const genTextAreaValueMutation = (textarea: HTMLTextAreaElement) => {
    const value = Array.from(
      dom.childNodes(textarea),
      (cn) => dom.textContent(cn) || '',
    ).join('');
    attributeCursorOf(textarea).attributes.value = maskInputValue(
      textarea,
      value,
      options,
    );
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
            value &&
              needMaskingText(
                m.target,
                maskTextClass,
                maskTextSelector,
                true, // checkAncestors
              )
              ? maskText(value, closestElementOfNode(m.target), maskTextFn)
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
          value = maskInputValue(target, value, options);
        }
        if (
          isBlocked(m.target, blockClass, blockSelector, false) ||
          value === m.oldValue
        ) {
          return;
        }

        if (
          tagNameLower === 'iframe' &&
          (attributeName === 'srcdoc' || attributeName === 'src')
        ) {
          const iframe = target as HTMLIFrameElement;
          // we record its document instead, with blocking and masking applied
          // the browser ignores src next to srcdoc, but replay would load it
          if (canSeeIntoSrcdoc(iframe)) return;
          if (
            attributeName === 'srcdoc' &&
            value === null &&
            iframe.hasAttribute('src') &&
            iframe.contentDocument
          ) {
            // the browser loads src now, which we left out until here
            attributeName = 'src';
            value = iframe.src;
          }
          if (attributeName === 'src' && !keepIframeSrcFn(value as string)) {
            if (iframe.contentDocument) return;
            // we can't record it directly as we can't see into it
            // preserve the src attribute so a decision can be taken at replay time
            attributeName = 'rr_src';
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

        if (!ignoreAttribute(tagNameLower, attributeName)) {
          // overwrite attribute if the mutations was triggered in same time
          item.attributes[attributeName] = transformAttribute(
            doc,
            tagNameLower,
            toLowerCase(attributeName),
            value,
          );
          if (attributeName === 'style') {
            const oldStyle = doc.createElement('span').style;
            if (m.oldValue) oldStyle.cssText = m.oldValue;
            diffStyle(oldStyle, target.style, item);
          } else if (attributeName === 'open' && target.tagName === 'DIALOG') {
            item.attributes['rr_open_mode'] = target.matches('dialog:modal')
              ? 'modal'
              : 'non-modal';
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
          } else if (movedSet.has(n) && moves.has(moveKey(nodeId, parentId))) {
            deepDelete(movedSet, n);
          } else {
            removes.push({
              parentId,
              id: nodeId,
              isShadow:
                (targetIsShadowRoot && isNativeShadowDom(m.target)) ||
                undefined,
            });
            addTree(removedTrees, n);
          }
          mapRemoves.add(n);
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
      if (target && mirror.hasNode(target)) {
        moves.add(moveKey(mirror.getId(n), mirror.getId(target)));
      }
    } else {
      addedSet.add(n);
      droppedSet.delete(n);
    }

    // if this node is blocked `serializeNode` will turn it into a placeholder element
    // but we have to remove it's children otherwise they will be added as placeholders too
    if (!isBlocked(n, blockClass, blockSelector, false)) {
      dom.childNodes(n).forEach((childN) => genAdds(childN));
      const shadowRoot = dom.shadowRoot(n);
      if (shadowRoot) {
        dom.childNodes(shadowRoot).forEach((childN) => {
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
      if (!frozen) return;
      frozen = false;
      emit();
    },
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

function deepDelete(addsSet: Set<Node>, n: Node) {
  addsSet.delete(n);
  dom.childNodes(n).forEach((childN) => deepDelete(addsSet, childN));
}

function addTree(set: Set<Node>, n: Node) {
  if (set.has(n)) return;
  set.add(n);
  dom.childNodes(n).forEach((childN) => addTree(set, childN));
}

function isSelfOrAncestorInSet(set: Set<Node>, n: Node): boolean {
  if (set.size === 0) return false;
  for (let node: Node | null = n; node; node = dom.parentNode(node)) {
    if (set.has(node)) return true;
  }
  return false;
}

/** Adds the differences between two styles to a cursor. */
function diffStyle(
  oldStyle: CSSStyleDeclaration,
  style: CSSStyleDeclaration,
  { styleDiff, unchangedStyles }: AttributeCursor,
) {
  for (const name of Array.from(style)) {
    const value = style.getPropertyValue(name);
    const priority = style.getPropertyPriority(name);
    if (
      value === oldStyle.getPropertyValue(name) &&
      priority === oldStyle.getPropertyPriority(name)
    ) {
      unchangedStyles[name] = [value, priority]; // for checking
    } else {
      styleDiff[name] = priority === '' ? value : [value, priority];
    }
  }
  for (const name of Array.from(oldStyle)) {
    if (style.getPropertyValue(name) === '') {
      // "if not set, returns the empty string"
      styleDiff[name] = false; // delete
    }
  }
}

/** Returns the attributes, with only the changed styles if that is shorter. */
function compactStyle({
  attributes,
  styleDiff,
  unchangedStyles,
}: AttributeCursor): AttributeCursor['attributes'] {
  const { style } = attributes;
  if (typeof style === 'string') {
    const diff = JSON.stringify(styleDiff);
    const count = (css: string) => css.split('var(').length;
    if (
      // (which was the whole point of #464 'compact style mutation').
      diff.length < style.length &&
      // also: CSSOM fails badly when var() is present on shorthand properties, so only proceed with
      // the compact style mutation if these have all been accounted for
      count(diff + JSON.stringify(unchangedStyles)) === count(style)
    ) {
      attributes.style = styleDiff;
    }
  }
  return attributes;
}
