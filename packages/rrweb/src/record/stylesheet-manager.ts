import { stringifyRule } from '@faststats-internal/rrweb-snapshot';
import type {
  elementNode,
  serializedNodeWithId,
  adoptedStyleSheetCallback,
  adoptedStyleSheetParam,
  attributeMutation,
  mutationCallBack,
} from '@faststats-internal/rrweb-types';
import { StyleSheetMirror } from '../utils';

export type StylesheetManager = ReturnType<typeof createStylesheetManager>;

export function createStylesheetManager({
  mutationCb,
  adoptedStyleSheetCb,
}: {
  mutationCb: mutationCallBack;
  adoptedStyleSheetCb: adoptedStyleSheetCallback;
}) {
  const styleMirror = new StyleSheetMirror();
  return {
    styleMirror,

    attachLinkElement(childSn: serializedNodeWithId) {
      const { attributes } = childSn as elementNode;
      if ('_cssText' in attributes)
        mutationCb({
          adds: [],
          removes: [],
          texts: [],
          attributes: [
            {
              id: childSn.id,
              attributes: attributes as attributeMutation['attributes'],
            },
          ],
        });
    },

    adoptStyleSheets(
      // undefined in old browsers that don't support adoptedStyleSheets
      sheets: readonly CSSStyleSheet[] | undefined,
      hostId: number,
    ) {
      if (!sheets?.length) return;
      const adoptedStyleSheetData: adoptedStyleSheetParam = {
        id: hostId,
        styleIds: [],
      };
      const styles: NonNullable<adoptedStyleSheetParam['styles']> = [];
      for (const sheet of sheets) {
        const isNew = !styleMirror.has(sheet);
        const styleId = styleMirror.add(sheet);
        if (isNew) {
          styles.push({
            styleId,
            rules: Array.from(sheet.cssRules, (r, index) => ({
              rule: stringifyRule(r, sheet.href),
              index,
            })),
          });
        }
        adoptedStyleSheetData.styleIds.push(styleId);
      }
      if (styles.length > 0) adoptedStyleSheetData.styles = styles;
      adoptedStyleSheetCb(adoptedStyleSheetData);
    },

    reset() {
      styleMirror.reset();
    },
  };
}
