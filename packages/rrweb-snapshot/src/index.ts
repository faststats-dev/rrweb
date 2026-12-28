import snapshot, {
  serializeNodeWithId,
  transformAttribute,
  ignoreAttribute,
  slimDOMDefaults,
  maskInputOptionsDefaults,
  visitSnapshot,
  cleanupSnapshot,
  needMaskingText,
  IGNORED_NODE,
  genId,
} from './snapshot';
import rebuild, {
  buildNodeWithSN,
  adaptCssForReplay,
  createCache,
  createSandboxedIframe,
  rebuildIntoSandboxedIframe,
} from './rebuild';
export * from './types';
// Only the helpers that other rrweb packages use.
export {
  IdMirror,
  Mirror,
  createMirror,
  isShadowRoot,
  isNativeShadowDom,
  maskInputValue,
  maskText,
  matchesClassOrSelector,
  getInputType,
  canSeeIntoSrcdoc,
  toLowerCase,
  stringifyRule,
} from './utils';

export {
  snapshot,
  serializeNodeWithId,
  rebuild,
  createSandboxedIframe,
  rebuildIntoSandboxedIframe,
  buildNodeWithSN,
  adaptCssForReplay,
  createCache,
  transformAttribute,
  ignoreAttribute,
  slimDOMDefaults,
  maskInputOptionsDefaults,
  visitSnapshot,
  cleanupSnapshot,
  needMaskingText,
  IGNORED_NODE,
  genId,
};
export type { SerializeOptions } from './snapshot';
