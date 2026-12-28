import {
  type MaskInputOptions,
  maskInputValue,
  Mirror,
  getInputType,
  toLowerCase,
} from '@faststats-internal/rrweb-snapshot';
import {
  throttle,
  on,
  hookSetter,
  inDom,
  getWindowScroll,
  getWindowHeight,
  getWindowWidth,
  isBlocked,
  legacy_isTouchEvent,
  StyleSheetMirror,
  nowTimestamp,
} from '../utils';
import {
  overrideFunction,
  overrideProperty,
} from '@faststats-internal/rrweb-utils';
import type { observerParam, MutationBufferParam } from '../types';
import {
  IncrementalSource,
  MouseInteractions,
  PointerTypes,
  MediaInteractions,
} from '@faststats-internal/rrweb-types';
import type {
  mousePosition,
  listenerHandler,
  inputValue,
  fontParam,
  IWindow,
  SelectionRange,
  styleSheetRuleParam,
  styleDeclarationParam,
} from '@faststats-internal/rrweb-types';
import createMutationBuffer, { type MutationBuffer } from './mutation';
import { callbackWrapper } from './error-handler';
import * as dom from '@faststats-internal/rrweb-utils';

// eslint-disable-next-line @typescript-eslint/no-empty-function
const noop = () => {};

/** Returns a function that calls every handler, for stopping observers. */
const stopAll = (handlers: listenerHandler[]): listenerHandler =>
  callbackWrapper(() => handlers.forEach((h) => h()));

// one principal mutation buffer, but also one per shadowRoot/iframe on the page
export const mutationBuffers = new Set<MutationBuffer>();

function getEventTarget(event: Event): EventTarget | null {
  try {
    const path = event.composedPath();
    if (path.length) {
      return path[0];
    }
  } catch {
    // fallback to `event.target` below
  }

  return event && event.target;
}

export function initMutationObserver(
  options: MutationBufferParam,
  rootEl: Node,
): listenerHandler {
  // see mutation.ts for details
  const mutationBuffer = createMutationBuffer(options);
  mutationBuffers.add(mutationBuffer);
  const [ObserverCtor, releaseObserverConstructor] = dom.mutationObserverCtor();
  const observer = new (ObserverCtor as new (
    callback: MutationCallback,
  ) => MutationObserver)(callbackWrapper(mutationBuffer.processMutations));
  observer.observe(rootEl, {
    attributes: true,
    attributeOldValue: true,
    characterData: true,
    characterDataOldValue: true,
    childList: true,
    subtree: true,
  });
  const stop = () => {
    observer.disconnect();
    mutationBuffers.delete(mutationBuffer);
    releaseObserverConstructor();
  };
  return stop;
}

function initMoveObserver({
  mousemoveCb,
  sampling,
  doc,
  mirror,
}: observerParam): listenerHandler {
  if (sampling.mousemove === false) return noop;

  const threshold =
    typeof sampling.mousemove === 'number' ? sampling.mousemove : 50;
  const callbackThreshold =
    typeof sampling.mousemoveCallback === 'number'
      ? sampling.mousemoveCallback
      : 500;

  let positions: mousePosition[] = [];
  let timeBaseline: number | null;
  const wrappedCb = throttle(
    callbackWrapper(
      (
        source:
          | typeof IncrementalSource.MouseMove
          | typeof IncrementalSource.TouchMove
          | typeof IncrementalSource.Drag,
      ) => {
        const totalOffset = Date.now() - timeBaseline!;
        mousemoveCb(
          positions.map((p) => {
            p.timeOffset -= totalOffset;
            return p;
          }),
          source,
        );
        positions = [];
        timeBaseline = null;
      },
    ),
    callbackThreshold,
  );
  const updatePosition = throttle<MouseEvent | TouchEvent | DragEvent>(
    callbackWrapper((evt) => {
      const target = getEventTarget(evt);
      // 'legacy' here as we could switch to https://developer.mozilla.org/en-US/docs/Web/API/Element/pointermove_event
      const { clientX, clientY } = legacy_isTouchEvent(evt)
        ? evt.changedTouches[0]
        : evt;
      if (!timeBaseline) {
        timeBaseline = nowTimestamp();
      }
      positions.push({
        x: clientX,
        y: clientY,
        id: mirror.getId(target as Node),
        timeOffset: nowTimestamp() - timeBaseline,
      });
      // The type, as events of iframes are instances of their window's classes.
      wrappedCb(
        evt.type === 'drag'
          ? IncrementalSource.Drag
          : evt.type === 'touchmove'
            ? IncrementalSource.TouchMove
            : IncrementalSource.MouseMove,
      );
    }),
    threshold,
    {
      trailing: false,
    },
  );
  const handlers = [
    on('mousemove', updatePosition, doc),
    on('touchmove', updatePosition, doc),
    on('drag', updatePosition, doc),
  ];
  return stopAll(handlers);
}

function initMouseInteractionObserver({
  mouseInteractionCb,
  doc,
  mirror,
  blockClass,
  blockSelector,
  sampling,
}: observerParam): listenerHandler {
  if (sampling.mouseInteraction === false) return noop;
  const disableMap: Record<string, boolean | undefined> =
    sampling.mouseInteraction === true ||
    sampling.mouseInteraction === undefined
      ? {}
      : sampling.mouseInteraction;

  const handlers: listenerHandler[] = [];
  let currentPointerType: PointerTypes | null = null;
  const getHandler = (eventKey: keyof typeof MouseInteractions) => {
    return (event: MouseEvent | TouchEvent | PointerEvent) => {
      const target = getEventTarget(event) as Node;
      if (isBlocked(target, blockClass, blockSelector, true)) {
        return;
      }
      let pointerType: PointerTypes | null = null;
      let thisEventKey = eventKey;
      if ('pointerType' in event) {
        switch (event.pointerType) {
          case 'mouse':
            pointerType = PointerTypes.Mouse;
            break;
          case 'touch':
            pointerType = PointerTypes.Touch;
            break;
          case 'pen':
            pointerType = PointerTypes.Pen;
            break;
        }
        if (pointerType === PointerTypes.Touch) {
          if (eventKey === 'MouseDown') {
            // we are actually listening on 'pointerdown'
            thisEventKey = 'TouchStart';
          } else if (eventKey === 'MouseUp') {
            // we are actually listening on 'pointerup'
            thisEventKey = 'TouchEnd';
          }
        } else if (eventKey === 'TouchCancel') {
          // we are listening on 'pointercancel'
          return;
        } else if (pointerType === PointerTypes.Pen) {
          // TODO: these will get incorrectly emitted as MouseDown/MouseUp
        }
      } else if (legacy_isTouchEvent(event)) {
        pointerType = PointerTypes.Touch;
      }
      if (pointerType !== null) {
        currentPointerType = pointerType;
        if (
          (thisEventKey.startsWith('Touch') &&
            pointerType === PointerTypes.Touch) ||
          (thisEventKey.startsWith('Mouse') &&
            pointerType === PointerTypes.Mouse)
        ) {
          // don't output redundant info
          pointerType = null;
        }
      } else if (eventKey === 'Click') {
        pointerType = currentPointerType;
        currentPointerType = null; // cleanup as we've used it
      }
      const e = legacy_isTouchEvent(event) ? event.changedTouches[0] : event;
      if (!e) {
        return;
      }
      const id = mirror.getId(target);
      const { clientX, clientY } = e;
      mouseInteractionCb({
        type: MouseInteractions[thisEventKey],
        id,
        x: clientX,
        y: clientY,
        ...(pointerType !== null && { pointerType }),
      });
    };
  };
  (
    Object.keys(MouseInteractions) as (keyof typeof MouseInteractions)[]
  ).forEach((eventKey) => {
    if (
      eventKey === 'TouchMove_Departed' ||
      // these are handled by pointerdown/pointerup
      eventKey === 'TouchStart' ||
      eventKey === 'TouchEnd' ||
      disableMap[eventKey] === false
    ) {
      return;
    }
    const eventName =
      eventKey === 'MouseDown' || eventKey === 'MouseUp'
        ? toLowerCase(eventKey).replace('mouse', 'pointer')
        : eventKey === 'TouchCancel'
          ? // e.g. when the touch scrolls the page, instead of pointerup
            'pointercancel'
          : toLowerCase(eventKey);
    handlers.push(on(eventName, callbackWrapper(getHandler(eventKey)), doc));
  });
  return stopAll(handlers);
}

export function initScrollObserver({
  scrollCb,
  doc,
  mirror,
  blockClass,
  blockSelector,
  sampling,
}: Pick<
  observerParam,
  'scrollCb' | 'doc' | 'mirror' | 'blockClass' | 'blockSelector' | 'sampling'
>): listenerHandler {
  const updatePosition = throttle<UIEvent>(
    callbackWrapper((evt) => {
      const target = getEventTarget(evt);
      if (
        !target ||
        isBlocked(target as Node, blockClass, blockSelector, true)
      ) {
        return;
      }
      const id = mirror.getId(target as Node);
      if (target === doc && doc.defaultView) {
        const scrollLeftTop = getWindowScroll(doc.defaultView);
        scrollCb({
          id,
          x: scrollLeftTop.left,
          y: scrollLeftTop.top,
        });
      } else {
        scrollCb({
          id,
          x: (target as HTMLElement).scrollLeft,
          y: (target as HTMLElement).scrollTop,
        });
      }
    }),
    sampling.scroll || 100,
  );
  return on('scroll', updatePosition, doc);
}

function initViewportResizeObserver({
  viewportResizeCb,
}: observerParam): listenerHandler {
  let lastH = -1;
  let lastW = -1;
  const updateDimension = throttle(
    callbackWrapper(() => {
      const height = getWindowHeight();
      const width = getWindowWidth();
      if (lastH !== height || lastW !== width) {
        viewportResizeCb({
          width: Number(width),
          height: Number(height),
        });
        lastH = height;
        lastW = width;
      }
    }),
    200,
  );
  return on('resize', updateDimension, window);
}

const INPUT_TAGS = ['INPUT', 'TEXTAREA', 'SELECT'];
const lastInputValueMap: WeakMap<EventTarget, inputValue> = new WeakMap();
function initInputObserver({
  inputCb,
  doc,
  mirror,
  blockClass,
  blockSelector,
  ignoreClass,
  ignoreSelector,
  maskInputOptions,
  maskInputFn,
  sampling,
  userTriggeredOnInput,
  recordDOM,
}: observerParam): listenerHandler {
  function eventHandler(event: Event) {
    let target = getEventTarget(event) as HTMLElement | null;
    const userTriggered = event.isTrusted;

    /**
     * If a site changes the value 'selected' of an option element, the value of its select element changes as well.
     * We can treat this change as a value change of the select element the option belongs to.
     */
    if (target && target.tagName === 'OPTION') {
      target = target.closest('select');
    }
    const tagName = target && target.tagName;
    if (
      !target ||
      !tagName ||
      !INPUT_TAGS.includes(tagName) ||
      isBlocked(target, blockClass, blockSelector, true)
    ) {
      return;
    }

    if (
      target.classList.contains(ignoreClass) ||
      (ignoreSelector && target.matches(ignoreSelector))
    ) {
      return;
    }
    let text = (target as HTMLInputElement).value;
    let isChecked = false;
    const type: Lowercase<string> = getInputType(target) || '';

    if (type === 'radio' || type === 'checkbox') {
      isChecked = (target as HTMLInputElement).checked;
    } else if (
      maskInputOptions[tagName.toLowerCase() as keyof MaskInputOptions] ||
      maskInputOptions[type as keyof MaskInputOptions]
    ) {
      text = maskInputValue({
        element: target,
        maskInputOptions,
        tagName,
        type,
        value: text,
        maskInputFn,
      });
    }
    cbWithDedup(
      target,
      userTriggeredOnInput
        ? { text, isChecked, userTriggered }
        : { text, isChecked },
    );
    // if a radio was checked
    // the other radios with the same name attribute will be unchecked.
    const name: string | undefined = (target as HTMLInputElement).name;
    if (type === 'radio' && name && isChecked) {
      doc.getElementsByName(name).forEach((el) => {
        if (el !== target && (el as HTMLInputElement).type === 'radio') {
          const text = (el as HTMLInputElement).value;
          cbWithDedup(
            el,
            userTriggeredOnInput
              ? { text, isChecked: !isChecked, userTriggered: false }
              : { text, isChecked: !isChecked },
          );
        }
      });
    }
  }
  function cbWithDedup(target: EventTarget, v: inputValue) {
    const lastInputValue = lastInputValueMap.get(target);
    if (
      !lastInputValue ||
      lastInputValue.text !== v.text ||
      lastInputValue.isChecked !== v.isChecked
    ) {
      lastInputValueMap.set(target, v);
      const id = mirror.getId(target as Node);
      inputCb({
        ...v,
        id,
      });
    }
  }
  const wrappedEventHandler = callbackWrapper(eventHandler);
  const events = sampling.input === 'last' ? ['change'] : ['input', 'change'];
  const handlers: listenerHandler[] = events.map((eventName) =>
    on(eventName, wrappedEventHandler, doc),
  );
  // Without a snapshot, changes made by scripts can't be matched to an element.
  if (!recordDOM) return stopAll(handlers);
  // initObservers only calls this when doc.defaultView is set
  const currentWindow = doc.defaultView as IWindow;
  const hookProperties: Array<[HTMLElement, string]> = [
    [currentWindow.HTMLInputElement.prototype, 'value'],
    [currentWindow.HTMLInputElement.prototype, 'checked'],
    [currentWindow.HTMLSelectElement.prototype, 'value'],
    [currentWindow.HTMLTextAreaElement.prototype, 'value'],
    // Some UI library use selectedIndex to set select value
    [currentWindow.HTMLSelectElement.prototype, 'selectedIndex'],
    [currentWindow.HTMLOptionElement.prototype, 'selected'],
  ];
  for (const [prototype, key] of hookProperties) {
    handlers.push(
      hookSetter(prototype, key, (target) => {
        // e.g. an input that is not in the document
        if (mirror.getId(target) === -1) return;
        // mock to a normal event
        wrappedEventHandler({
          target: target as EventTarget,
          isTrusted: false, // userTriggered to false as this could well be programmatic
        } as Event);
      }),
    );
  }
  return stopAll(handlers);
}

// Look the rule up in place: copying a big CSSRuleList on every rule
// insertion or deletion is wasted work.
function indexOfRule(rules: CSSRuleList, rule: CSSRule): number {
  return Array.prototype.indexOf.call(rules, rule);
}

function getNestedCSSRulePositions(rule: CSSRule): number[] {
  const positions: number[] = [];
  let child = rule;
  while (child.parentRule) {
    const parent = child.parentRule as CSSGroupingRule;
    positions.unshift(indexOfRule(parent.cssRules, child));
    child = parent;
  }
  if (child.parentStyleSheet) {
    positions.unshift(indexOfRule(child.parentStyleSheet.cssRules, child));
  }
  return positions;
}

/**
 * For StyleSheets in Element, this function retrieves id of its host element.
 * For adopted StyleSheets, this function retrieves its styleId from a styleMirror.
 * Returns null when the sheet is not recorded.
 */
function getIdAndStyleId(
  sheet: CSSStyleSheet | undefined | null,
  mirror: Mirror,
  styleMirror: StyleSheetMirror,
): { id?: number; styleId?: number } | null {
  if (!sheet) return null;
  let id: number | undefined;
  let styleId: number | undefined;
  if (sheet.ownerNode) id = mirror.getId(sheet.ownerNode);
  else styleId = styleMirror.getId(sheet);
  // Unknown nodes and sheets have the id -1.
  return (id || styleId || -1) > 0 ? { id, styleId } : null;
}

/**
 * Replaces a method of `proto` with a Proxy that calls `before` with the
 * call's `this` and arguments, then the original method. Errors of either are
 * passed to the error handler.
 */
function proxyMethod<This, Args extends unknown[]>(
  proto: object,
  key: string,
  before: (thisArg: This, args: Args) => void,
): listenerHandler {
  return overrideFunction(proto, key, {
    apply: callbackWrapper((target, thisArg: This, args) => {
      before(thisArg, args as Args);
      return Reflect.apply(target, thisArg, args) as unknown;
    }),
  });
}

function initStyleSheetObserver(
  { styleSheetRuleCb, mirror, stylesheetManager }: observerParam,
  win: IWindow,
): listenerHandler {
  const sheetProto = win.CSSStyleSheet?.prototype;
  // If, for whatever reason, CSSStyleSheet is not available, we skip the observation of stylesheets.
  if (!sheetProto) return noop;

  const emit = (
    sheet: CSSStyleSheet | null,
    change: Omit<styleSheetRuleParam, 'id' | 'styleId'>,
  ) => {
    const ids = getIdAndStyleId(sheet, mirror, stylesheetManager.styleMirror);
    if (ids) styleSheetRuleCb({ ...ids, ...change });
  };

  const restores = [
    proxyMethod(
      sheetProto,
      'insertRule',
      (sheet: CSSStyleSheet, [rule, index]: [string, number?]) =>
        emit(sheet, { adds: [{ rule, index }] }),
    ),
    proxyMethod(
      sheetProto,
      'deleteRule',
      (sheet: CSSStyleSheet, [index]: [number]) =>
        emit(sheet, { removes: [{ index }] }),
    ),
    proxyMethod(
      sheetProto,
      'replace',
      (sheet: CSSStyleSheet, [replace]: [string]) => emit(sheet, { replace }),
    ),
    proxyMethod(
      sheetProto,
      'replaceSync',
      (sheet: CSSStyleSheet, [replaceSync]: [string]) =>
        emit(sheet, { replaceSync }),
    ),
    // The deprecated addRule and removeRule don't call the patched insertRule
    // and deleteRule.
    proxyMethod(
      sheetProto,
      'addRule',
      (
        sheet: CSSStyleSheet,
        [selector, style, index = sheet.cssRules.length]: [
          string,
          string,
          number?,
        ],
      ) => emit(sheet, { adds: [{ rule: `${selector} { ${style} }`, index }] }),
    ),
    proxyMethod(
      sheetProto,
      'removeRule',
      (sheet: CSSStyleSheet, [index = 0]: [number?]) =>
        emit(sheet, { removes: [{ index }] }),
    ),
  ];

  const groupingProto = win.CSSGroupingRule?.prototype;
  if (groupingProto) {
    restores.push(
      proxyMethod(
        groupingProto,
        'insertRule',
        (groupingRule: CSSRule, [rule, index]: [string, number?]) =>
          emit(groupingRule.parentStyleSheet, {
            adds: [
              {
                rule,
                index: [...getNestedCSSRulePositions(groupingRule), index || 0],
              },
            ],
          }),
      ),
      proxyMethod(
        groupingProto,
        'deleteRule',
        (groupingRule: CSSRule, [index]: [number]) =>
          emit(groupingRule.parentStyleSheet, {
            removes: [
              { index: [...getNestedCSSRulePositions(groupingRule), index] },
            ],
          }),
      ),
    );
  }

  return stopAll(restores);
}

export function initAdoptedStyleSheetObserver(
  {
    mirror,
    stylesheetManager,
  }: Pick<observerParam, 'mirror' | 'stylesheetManager'>,
  host: Document | ShadowRoot,
): listenerHandler {
  // host of adoptedStyleSheets is outermost document or IFrame's document,
  // or else a ShadowRoot
  const isDocument = host.nodeName === '#document';
  const hostId = mirror.getId(isDocument ? host : dom.host(host as ShadowRoot));
  const win = (isDocument ? (host as Document) : host.ownerDocument)
    ?.defaultView;
  const prototype = (isDocument ? win?.Document : win?.ShadowRoot)?.prototype;
  const originalPropertyDescriptor =
    prototype &&
    Object.getOwnPropertyDescriptor(prototype, 'adoptedStyleSheets');
  if (hostId === -1 || !originalPropertyDescriptor) return noop;

  // Shadow the prototype's accessor with one on the host itself.
  let active = true;
  const restore = overrideProperty(host, 'adoptedStyleSheets', {
    enumerable: originalPropertyDescriptor.enumerable,
    get(): CSSStyleSheet[] {
      return originalPropertyDescriptor.get?.call(this) as CSSStyleSheet[];
    },
    set(sheets: CSSStyleSheet[]) {
      const result = originalPropertyDescriptor.set?.call(this, sheets);
      if (!active) return result;
      try {
        stylesheetManager.adoptStyleSheets(sheets, hostId);
      } catch (e) {
        // for safety
      }
      return result;
    },
  });

  return callbackWrapper(() => {
    active = false;
    restore();
  });
}

function initStyleDeclarationObserver(
  {
    styleDeclarationCb,
    mirror,
    ignoreCSSAttributes,
    stylesheetManager,
  }: observerParam,
  win: IWindow,
): listenerHandler {
  const emit = (
    declaration: CSSStyleDeclaration,
    property: string,
    change: Pick<styleDeclarationParam, 'set' | 'remove'>,
  ) => {
    // ignore this mutation if we do not care about this css attribute
    if (ignoreCSSAttributes.has(property)) return;
    const ids = getIdAndStyleId(
      declaration.parentRule?.parentStyleSheet,
      mirror,
      stylesheetManager.styleMirror,
    );
    if (ids) {
      styleDeclarationCb({
        ...ids,
        ...change,
        // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
        index: getNestedCSSRulePositions(declaration.parentRule!),
      });
    }
  };

  const declarationProto = win.CSSStyleDeclaration.prototype;
  const restores = [
    proxyMethod(
      declarationProto,
      'setProperty',
      (
        declaration: CSSStyleDeclaration,
        [property, value, priority]: [string, string, string],
      ) => emit(declaration, property, { set: { property, value, priority } }),
    ),
    proxyMethod(
      declarationProto,
      'removeProperty',
      (declaration: CSSStyleDeclaration, [property]: [string]) =>
        emit(declaration, property, { remove: { property } }),
    ),
  ];

  return stopAll(restores);
}

function initMediaInteractionObserver({
  mediaInteractionCb,
  blockClass,
  blockSelector,
  mirror,
  sampling,
  doc,
}: observerParam): listenerHandler {
  const handler = (type: MediaInteractions) =>
    throttle(
      callbackWrapper((event: Event) => {
        const target = getEventTarget(event) as HTMLMediaElement | null;
        if (
          !target ||
          // not instanceof, as elements of iframes are of their window's class
          !/^(audio|video)$/i.test(target.nodeName) ||
          isBlocked(target, blockClass, blockSelector, true)
        ) {
          return;
        }
        const { currentTime, volume, muted, playbackRate, loop } = target;
        mediaInteractionCb({
          type,
          id: mirror.getId(target),
          currentTime,
          volume,
          muted,
          playbackRate,
          loop,
        });
      }),
      sampling.media || 500,
    );
  const handlers = [
    on('play', handler(MediaInteractions.Play), doc),
    on('pause', handler(MediaInteractions.Pause), doc),
    on('seeked', handler(MediaInteractions.Seeked), doc),
    on('volumechange', handler(MediaInteractions.VolumeChange), doc),
    on('ratechange', handler(MediaInteractions.RateChange), doc),
  ];
  return stopAll(handlers);
}

function initFontObserver({ fontCb, doc }: observerParam): listenerHandler {
  const win = doc.defaultView as IWindow;
  const fontMap = new WeakMap<FontFace, fontParam>();

  return stopAll([
    overrideFunction(win, 'FontFace', {
      construct(target, args, newTarget) {
        const fontFace = Reflect.construct(target, args, newTarget) as FontFace;
        const [family, source, descriptors] = args as ConstructorParameters<
          typeof FontFace
        >;
        fontMap.set(fontFace, {
          family,
          buffer: typeof source !== 'string',
          descriptors,
          fontSource:
            typeof source === 'string'
              ? source
              : JSON.stringify(
                  Array.from(new Uint8Array(source as ArrayBuffer)),
                ),
        });
        return fontFace;
      },
    }),
    overrideFunction(doc.fonts, 'add', {
      apply(target, fonts: FontFaceSet, args) {
        const fontFace = args[0] as FontFace;
        setTimeout(
          callbackWrapper(() => {
            const p = fontMap.get(fontFace);
            if (p) {
              fontCb(p);
              fontMap.delete(fontFace);
            }
          }),
          0,
        );
        return Reflect.apply(target, fonts, args) as unknown;
      },
    }),
  ]);
}

function initSelectionObserver(param: observerParam): listenerHandler {
  const { doc, mirror, blockClass, blockSelector, selectionCb } = param;
  let collapsed = true;

  const updateSelection = callbackWrapper(() => {
    const selection = doc.getSelection();

    if (!selection || (collapsed && selection.isCollapsed)) return;

    collapsed = selection.isCollapsed;

    const ranges: SelectionRange[] = [];
    for (let i = 0; i < selection.rangeCount; i++) {
      const range = selection.getRangeAt(i);

      const { startContainer, startOffset, endContainer, endOffset } = range;

      const blocked =
        isBlocked(startContainer, blockClass, blockSelector, true) ||
        isBlocked(endContainer, blockClass, blockSelector, true);

      if (blocked) continue;

      ranges.push({
        start: mirror.getId(startContainer),
        startOffset,
        end: mirror.getId(endContainer),
        endOffset,
      });
    }

    selectionCb({ ranges });
  });

  updateSelection();

  return on('selectionchange', updateSelection, doc);
}

function initAttachShadowObserver(
  { shadowDomManager }: observerParam,
  win: IWindow,
): listenerHandler {
  return overrideFunction(win.Element.prototype, 'attachShadow', {
    apply(target, host: Element, args) {
      const result: unknown = Reflect.apply(target, host, args);
      // For the shadow dom elements in the document, monitor their dom mutations.
      // For shadow dom elements that aren't in the document yet,
      // we start monitoring them once their shadow dom host is appended to the document.
      const shadowRoot = dom.shadowRoot(host);
      if (shadowRoot && inDom(host))
        shadowDomManager.addShadowRoot(shadowRoot, dom.ownerDocument(host)!);
      return result;
    },
  });
}

export function initObservers(o: observerParam): listenerHandler {
  const currentWindow = o.doc.defaultView; // basically document.window
  if (!currentWindow) return noop;

  const handlers: listenerHandler[] = [];
  if (o.recordDOM) handlers.push(initMutationObserver(o, o.doc));
  handlers.push(
    initMoveObserver(o),
    initMouseInteractionObserver(o),
    initScrollObserver(o),
    initInputObserver(o),
    initMediaInteractionObserver(o),
  );
  // The size of the viewport is that of the main window, not of an iframe.
  if (currentWindow === window) handlers.push(initViewportResizeObserver(o));
  if (o.recordDOM) {
    handlers.push(
      initStyleSheetObserver(o, currentWindow),
      initAdoptedStyleSheetObserver(o, o.doc),
      initStyleDeclarationObserver(o, currentWindow),
      initAttachShadowObserver(o, currentWindow),
    );
    if (o.collectFonts) handlers.push(initFontObserver(o));
  }
  handlers.push(initSelectionObserver(o));
  for (const { plugin, callback } of o.plugins) {
    if (plugin.observer) {
      handlers.push(plugin.observer(callback, currentWindow, plugin.options));
    }
  }

  return stopAll(handlers);
}
