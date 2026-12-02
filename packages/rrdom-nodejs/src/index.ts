import { polyfillRAF, polyfillNode, polyfillDocument } from './polyfill';
polyfillRAF();
polyfillNode();
polyfillDocument();
export * from './document-nodejs';
