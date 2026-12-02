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
      sheets: CSSStyleSheet[] | readonly CSSStyleSheet[],
      hostId: number,
    ) {
      if (sheets.length === 0) return;
      const adoptedStyleSheetData: adoptedStyleSheetParam = {
        id: hostId,
        styleIds: [] as number[],
      };
      const styles: NonNullable<adoptedStyleSheetParam['styles']> = [];
      for (const sheet of sheets) {
        let styleId;
        if (!styleMirror.has(sheet)) {
          styleId = styleMirror.add(sheet);
          styles.push({
            styleId,
            rules: Array.from(sheet.cssRules, (r, index) => ({
              rule: stringifyRule(r, sheet.href),
              index,
            })),
          });
        } else styleId = styleMirror.getId(sheet);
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
