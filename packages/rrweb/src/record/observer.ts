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
  getWindowScroll,
  getWindowHeight,
  getWindowWidth,
  isBlocked,
  legacy_isTouchEvent,
  StyleSheetMirror,
  nowTimestamp,
} from '../utils';
import { patch } from '@faststats-internal/rrweb-utils';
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
  hookResetter,
  fontParam,
  IWindow,
  SelectionRange,
  styleSheetRuleParam,
  styleDeclarationParam,
} from '@faststats-internal/rrweb-types';
import MutationBuffer from './mutation';
import { callbackWrapper } from './error-handler';
import * as dom from '@faststats-internal/rrweb-utils';

// eslint-disable-next-line @typescript-eslint/no-empty-function
const noop = () => {};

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
  const mutationBuffer = new MutationBuffer();
  mutationBuffers.add(mutationBuffer);
  // see mutation.ts for details
  mutationBuffer.init(options);
  const [ObserverCtor, releaseObserverConstructor] = dom.mutationObserverCtor();
  const observer = new (ObserverCtor as new (
    callback: MutationCallback,
  ) => MutationObserver)(
    callbackWrapper(mutationBuffer.processMutations.bind(mutationBuffer)),
  );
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
          | IncrementalSource.MouseMove
          | IncrementalSource.TouchMove
          | IncrementalSource.Drag,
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
  const updatePosition = callbackWrapper(
    throttle<MouseEvent | TouchEvent | DragEvent>(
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
        // it is possible DragEvent is undefined even on devices
        // that support event 'drag'
        wrappedCb(
          typeof DragEvent !== 'undefined' && evt instanceof DragEvent
            ? IncrementalSource.Drag
            : evt instanceof MouseEvent
              ? IncrementalSource.MouseMove
              : IncrementalSource.TouchMove,
        );
      }),
      threshold,
      {
        trailing: false,
      },
    ),
  );
  const handlers = [
    on('mousemove', updatePosition, doc),
    on('touchmove', updatePosition, doc),
    on('drag', updatePosition, doc),
  ];
  return callbackWrapper(() => {
    handlers.forEach((h) => h());
  });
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
          if (MouseInteractions[eventKey] === MouseInteractions.MouseDown) {
            // we are actually listening on 'pointerdown'
            thisEventKey = 'TouchStart';
          } else if (
            MouseInteractions[eventKey] === MouseInteractions.MouseUp
          ) {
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
      } else if (MouseInteractions[eventKey] === MouseInteractions.Click) {
        pointerType = currentPointerType;
        currentPointerType = null; // cleanup as we've used it
      }
      const e = legacy_isTouchEvent(event) ? event.changedTouches[0] : event;
      if (!e) {
        return;
      }
      const id = mirror.getId(target);
      const { clientX, clientY } = e;
      callbackWrapper(mouseInteractionCb)({
        type: MouseInteractions[thisEventKey],
        id,
        x: clientX,
        y: clientY,
        ...(pointerType !== null && { pointerType }),
      });
    };
  };
  Object.keys(MouseInteractions)
    .filter(
      (key) =>
        Number.isNaN(Number(key)) &&
        !key.endsWith('_Departed') &&
        disableMap[key] !== false,
    )
    .forEach((eventKey: keyof typeof MouseInteractions) => {
      let eventName = toLowerCase(eventKey);
      const handler = getHandler(eventKey);
      switch (MouseInteractions[eventKey]) {
        case MouseInteractions.MouseDown:
        case MouseInteractions.MouseUp:
          eventName = eventName.replace(
            'mouse',
            'pointer',
          ) as unknown as typeof eventName;
          break;
        case MouseInteractions.TouchCancel:
          // e.g. when the touch scrolls the page, instead of pointerup
          eventName = 'pointercancel' as unknown as typeof eventName;
          break;
        case MouseInteractions.TouchStart:
        case MouseInteractions.TouchEnd:
          // these are handled by pointerdown/pointerup
          return;
      }
      handlers.push(on(eventName, handler, doc));
    });
  return callbackWrapper(() => {
    handlers.forEach((h) => h());
  });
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
  const updatePosition = callbackWrapper(
    throttle<UIEvent>(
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
    ),
  );
  return on('scroll', updatePosition, doc);
}

function initViewportResizeObserver(
  { viewportResizeCb }: observerParam,
  { win }: { win: IWindow },
): listenerHandler {
  let lastH = -1;
  let lastW = -1;
  const updateDimension = callbackWrapper(
    throttle(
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
    ),
  );
  return on('resize', updateDimension, win);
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
}: observerParam): listenerHandler {
  function eventHandler(event: Event) {
    let target = getEventTarget(event) as HTMLElement | null;
    const userTriggered = event.isTrusted;
    const tagName = target && target.tagName;

    /**
     * If a site changes the value 'selected' of an option element, the value of its parent element, usually a select element, will be changed as well.
     * We can treat this change as a value change of the select element the current target belongs to.
     */
    if (target && tagName === 'OPTION') {
      target = dom.parentElement(target);
    }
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
      doc
        .querySelectorAll(`input[type="radio"][name="${name}"]`)
        .forEach((el) => {
          if (el !== target) {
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
      wrappedInputCb({
        ...v,
        id,
      });
    }
  }
  const wrappedInputCb = callbackWrapper(inputCb);
  const wrappedEventHandler = callbackWrapper(eventHandler);
  const events = sampling.input === 'last' ? ['change'] : ['input', 'change'];
  const handlers: Array<listenerHandler | hookResetter> = events.map(
    (eventName) => on(eventName, wrappedEventHandler, doc),
  );
  // initObservers only calls this when doc.defaultView is set
  const currentWindow = doc.defaultView as IWindow;
  const propertyDescriptor = currentWindow.Object.getOwnPropertyDescriptor(
    currentWindow.HTMLInputElement.prototype,
    'value',
  );
  const hookProperties: Array<[HTMLElement, string]> = [
    [currentWindow.HTMLInputElement.prototype, 'value'],
    [currentWindow.HTMLInputElement.prototype, 'checked'],
    [currentWindow.HTMLSelectElement.prototype, 'value'],
    [currentWindow.HTMLTextAreaElement.prototype, 'value'],
    // Some UI library use selectedIndex to set select value
    [currentWindow.HTMLSelectElement.prototype, 'selectedIndex'],
    [currentWindow.HTMLOptionElement.prototype, 'selected'],
  ];
  if (propertyDescriptor && propertyDescriptor.set) {
    handlers.push(
      ...hookProperties.map((p) =>
        hookSetter<HTMLElement>(
          p[0],
          p[1],
          {
            set() {
              // mock to a normal event
              wrappedEventHandler({
                target: this as EventTarget,
                isTrusted: false, // userTriggered to false as this could well be programmatic
              } as Event);
            },
          },
          false,
          currentWindow,
        ),
      ),
    );
  }
  return callbackWrapper(() => {
    handlers.forEach((h) => h());
  });
}

// Look the rule up in place: copying a big CSSRuleList on every rule
// insertion or deletion is wasted work.
function indexOfRule(rules: CSSRuleList, rule: CSSRule): number {
  return Array.prototype.indexOf.call(rules, rule);
}

function getNestedCSSRulePositions(rule: CSSRule): number[] {
  const positions: number[] = [];
  let child = rule;
  while (
    typeof CSSGroupingRule !== 'undefined' &&
    child.parentRule instanceof CSSGroupingRule
  ) {
    positions.unshift(indexOfRule(child.parentRule.cssRules, child));
    child = child.parentRule;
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
 * call's `this` and arguments, then the original method. Returns a function
 * that puts the original back.
 */
function proxyMethod<This, Args extends unknown[]>(
  proto: object,
  key: string,
  before: (thisArg: This, args: Args) => void,
): listenerHandler {
  type Method = (this: This, ...args: Args) => unknown;
  const methods = proto as Record<string, Method>;
  const original = methods[key];
  methods[key] = new Proxy(original, {
    apply: callbackWrapper((target: Method, thisArg: This, args: Args) => {
      before(thisArg, args);
      return target.apply(thisArg, args);
    }),
  });
  return () => {
    methods[key] = original;
  };
}

function initStyleSheetObserver(
  { styleSheetRuleCb, mirror, stylesheetManager }: observerParam,
  { win }: { win: IWindow },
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
    proxyMethod(sheetProto, 'deleteRule', (sheet: CSSStyleSheet, [index]) =>
      emit(sheet, { removes: [{ index: index as number }] }),
    ),
  ];
  if ('replace' in sheetProto) {
    restores.push(
      proxyMethod(sheetProto, 'replace', (sheet: CSSStyleSheet, [text]) =>
        emit(sheet, { replace: text as string }),
      ),
    );
  }
  if ('replaceSync' in sheetProto) {
    restores.push(
      proxyMethod(sheetProto, 'replaceSync', (sheet: CSSStyleSheet, [text]) =>
        emit(sheet, { replaceSync: text as string }),
      ),
    );
  }

  // The deprecated addRule and removeRule don't call insertRule and
  // deleteRule, so route them through the patched methods.
  sheetProto.addRule = function (
    this: CSSStyleSheet,
    selector: string,
    styleBlock: string,
    index: number = this.cssRules.length,
  ) {
    const rule = `${selector} { ${styleBlock} }`;
    return sheetProto.insertRule.apply(this, [rule, index]);
  };
  sheetProto.removeRule = function (this: CSSStyleSheet, index: number) {
    return sheetProto.deleteRule.apply(this, [index]);
  };

  const groupingProto = win.CSSGroupingRule?.prototype;
  // Some environments, such as jsdom, lack these methods.
  if (
    groupingProto &&
    'insertRule' in groupingProto &&
    'deleteRule' in groupingProto
  ) {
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

  return callbackWrapper(() => {
    restores.forEach((restore) => restore());
  });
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
  const hostId = mirror.getId(
    host.nodeName === '#document' ? host : dom.host(host as ShadowRoot),
  );

  const patchTarget =
    host.nodeName === '#document'
      ? (host as Document).defaultView?.Document
      : host.ownerDocument?.defaultView?.ShadowRoot;
  const originalPropertyDescriptor = patchTarget?.prototype
    ? Object.getOwnPropertyDescriptor(
        patchTarget.prototype,
        'adoptedStyleSheets',
      )
    : undefined;
  if (hostId === -1 || !patchTarget || !originalPropertyDescriptor) return noop;

  // Patch adoptedStyleSheets by overriding the original one.
  Object.defineProperty(host, 'adoptedStyleSheets', {
    configurable: originalPropertyDescriptor.configurable,
    enumerable: originalPropertyDescriptor.enumerable,
    get(): CSSStyleSheet[] {
      return originalPropertyDescriptor.get?.call(this) as CSSStyleSheet[];
    },
    set(sheets: CSSStyleSheet[]) {
      const result = originalPropertyDescriptor.set?.call(this, sheets);
      try {
        stylesheetManager.adoptStyleSheets(sheets, hostId);
      } catch (e) {
        // for safety
      }
      return result;
    },
  });

  return callbackWrapper(() => {
    Object.defineProperty(host, 'adoptedStyleSheets', {
      configurable: originalPropertyDescriptor.configurable,
      enumerable: originalPropertyDescriptor.enumerable,
      // eslint-disable-next-line @typescript-eslint/unbound-method
      get: originalPropertyDescriptor.get,
      // eslint-disable-next-line @typescript-eslint/unbound-method
      set: originalPropertyDescriptor.set,
    });
  });
}

function initStyleDeclarationObserver(
  {
    styleDeclarationCb,
    mirror,
    ignoreCSSAttributes,
    stylesheetManager,
  }: observerParam,
  { win }: { win: IWindow },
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

  return callbackWrapper(() => {
    restores.forEach((restore) => restore());
  });
}

function initMediaInteractionObserver({
  mediaInteractionCb,
  blockClass,
  blockSelector,
  mirror,
  sampling,
  doc,
}: observerParam): listenerHandler {
  const handler = callbackWrapper((type: MediaInteractions) =>
    throttle(
      callbackWrapper((event: Event) => {
        const target = getEventTarget(event);
        if (
          !target ||
          !(target instanceof HTMLMediaElement) ||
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
    ),
  );
  const handlers = [
    on('play', handler(MediaInteractions.Play), doc),
    on('pause', handler(MediaInteractions.Pause), doc),
    on('seeked', handler(MediaInteractions.Seeked), doc),
    on('volumechange', handler(MediaInteractions.VolumeChange), doc),
    on('ratechange', handler(MediaInteractions.RateChange), doc),
  ];
  return callbackWrapper(() => {
    handlers.forEach((h) => h());
  });
}

function initFontObserver({ fontCb, doc }: observerParam): listenerHandler {
  const win = doc.defaultView as IWindow;
  const handlers: listenerHandler[] = [];

  const fontMap = new WeakMap<FontFace, fontParam>();

  const originalFontFace = win.FontFace;
  win.FontFace = function FontFace(
    family: string,
    source: string | ArrayBuffer,
    descriptors?: FontFaceDescriptors,
  ) {
    const fontFace = new originalFontFace(family, source, descriptors);
    fontMap.set(fontFace, {
      family,
      buffer: typeof source !== 'string',
      descriptors,
      fontSource:
        typeof source === 'string'
          ? source
          : JSON.stringify(Array.from(new Uint8Array(source))),
    });
    return fontFace;
  } as unknown as typeof FontFace;

  const restoreHandler = patch(
    doc.fonts,
    'add',
    function (original: (font: FontFace) => void) {
      return function (this: FontFaceSet, fontFace: FontFace) {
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
        return original.apply(this, [fontFace]);
      };
    },
  );

  handlers.push(() => {
    win.FontFace = originalFontFace;
  });
  handlers.push(restoreHandler);

  return callbackWrapper(() => {
    handlers.forEach((h) => h());
  });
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

  return on('selectionchange', updateSelection);
}

function initCustomElementObserver({
  doc,
  customElementCb,
}: observerParam): listenerHandler {
  const win = doc.defaultView as IWindow;
  if (!win.customElements) return noop;
  const restoreHandler = patch(
    win.customElements,
    'define',
    function (
      original: (
        name: string,
        constructor: CustomElementConstructor,
        options?: ElementDefinitionOptions,
      ) => void,
    ) {
      return function (
        name: string,
        constructor: CustomElementConstructor,
        options?: ElementDefinitionOptions,
      ) {
        try {
          customElementCb({
            define: {
              name,
            },
          });
        } catch (e) {
          console.warn(`Custom element callback failed for ${name}`);
        }
        return original.apply(this, [name, constructor, options]);
      };
    },
  );
  return restoreHandler;
}

export function initObservers(o: observerParam): listenerHandler {
  const currentWindow = o.doc.defaultView; // basically document.window
  if (!currentWindow) return noop;
  const win = { win: currentWindow };

  const handlers: listenerHandler[] = [];
  if (o.recordDOM) handlers.push(initMutationObserver(o, o.doc));
  handlers.push(
    initMoveObserver(o),
    initMouseInteractionObserver(o),
    initScrollObserver(o),
    initViewportResizeObserver(o, win),
    initInputObserver(o),
    initMediaInteractionObserver(o),
  );
  if (o.recordDOM) {
    handlers.push(
      initStyleSheetObserver(o, win),
      initAdoptedStyleSheetObserver(o, o.doc),
      initStyleDeclarationObserver(o, win),
    );
    if (o.collectFonts) handlers.push(initFontObserver(o));
  }
  handlers.push(initSelectionObserver(o), initCustomElementObserver(o));
  for (const plugin of o.plugins) {
    handlers.push(
      plugin.observer(plugin.callback, currentWindow, plugin.options),
    );
  }

  return callbackWrapper(() => {
    handlers.forEach((h) => h());
  });
}
