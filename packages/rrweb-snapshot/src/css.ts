/**
 * Rewrites recorded CSS so it works in the replay iframe:
 *
 * - `(min|max)-device-(width|height)` media features become
 *   `(min|max)-(width|height)`, because the replay iframe is not the device.
 * - every selector that contains `:hover` gets a copy where `:hover` is
 *   replaced by the `.\:hover` class, which the replayer sets on hovered
 *   elements.
 *
 * Everything else is copied through byte for byte. This is a small scanner,
 * not a CSS parser: it only finds rule preludes (the text before `{`) and
 * at-rule statements, skipping comments, strings, escapes and parentheses.
 */

const MEDIA_SELECTOR = /(max|min)-device-(width|height)/;
const MEDIA_SELECTOR_GLOBAL = new RegExp(MEDIA_SELECTOR.source, 'g');
const HOVER = ':hover';
const HOVER_GLOBAL = /:hover/g;

/**
 * Split a selector list on top-level commas, ignoring commas inside
 * parentheses, quotes or after a backslash. Each part is trimmed.
 */
export function splitSelectorList(selector: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let quote = '';
  let escaped = false;
  for (const char of selector) {
    if (escaped) {
      escaped = false;
    } else if (char === '\\') {
      escaped = true;
    } else if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '(') {
      depth++;
    } else if (char === ')') {
      if (depth > 0) depth--;
    } else if (char === ',' && depth === 0) {
      if (current !== '') parts.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  if (current !== '') parts.push(current.trim());
  return parts;
}

/** Remove comments outside strings, like postcss does for selectors. */
function stripComments(selector: string): string {
  let result = '';
  let i = 0;
  while (i < selector.length) {
    const char = selector[i];
    if (char === '/' && selector[i + 1] === '*') {
      i = skipComment(selector, i);
    } else if (char === '"' || char === "'") {
      const end = skipString(selector, i);
      result += selector.slice(i, end);
      i = end;
    } else if (char === '\\') {
      result += selector.slice(i, i + 2);
      i += 2;
    } else {
      result += char;
      i++;
    }
  }
  return result;
}

function addHoverClassSelectors(rawSelector: string): string {
  const selector = rawSelector.includes('/*')
    ? stripComments(rawSelector).trim()
    : rawSelector;
  let result = selector;
  for (const part of splitSelectorList(selector)) {
    if (part.includes(HOVER)) {
      result += ',\n' + part.replace(HOVER_GLOBAL, '.\\:hover');
    }
  }
  return result;
}

/**
 * Rewrite one prelude or statement, keeping its surrounding whitespace.
 * `isRulePrelude` is true for the text before a `{`.
 */
function rewriteSegment(segment: string, isRulePrelude: boolean): string {
  const start = segment.length - segment.trimStart().length;
  const end = segment.trimEnd().length;
  const core = segment.slice(start, end);
  if (!core) return segment;

  let rewritten = core;
  if (core[0] === '@') {
    rewritten = core.replace(MEDIA_SELECTOR_GLOBAL, '$1-$2');
  } else if (isRulePrelude && core.includes(HOVER)) {
    rewritten = addHoverClassSelectors(core);
  }
  if (rewritten === core) return segment;
  return segment.slice(0, start) + rewritten + segment.slice(end);
}

/** Index just past the string that starts at `start`, or the text length. */
function skipString(css: string, start: number): number {
  const quote = css[start];
  let i = start + 1;
  while (i < css.length) {
    const char = css[i];
    if (char === '\\') {
      i += 2;
    } else if (char === quote || char === '\n') {
      return i + 1;
    } else {
      i++;
    }
  }
  return css.length;
}

/** Index just past the comment that starts at `start`, or the text length. */
function skipComment(css: string, start: number): number {
  const end = css.indexOf('*/', start + 2);
  return end === -1 ? css.length : end + 2;
}

/**
 * Index just past the `}` that closes the block opened at `start`, for
 * custom property values such as `--x: { a: b }`.
 */
function skipBlock(css: string, start: number): number {
  let depth = 0;
  let i = start;
  while (i < css.length) {
    const char = css[i];
    if (char === '/' && css[i + 1] === '*') {
      i = skipComment(css, i);
      continue;
    }
    if (char === '"' || char === "'") {
      i = skipString(css, i);
      continue;
    }
    if (char === '\\') {
      i += 2;
      continue;
    }
    if (char === '{') depth++;
    else if (char === '}' && --depth === 0) return i + 1;
    i++;
  }
  return css.length;
}

export function adaptCss(cssText: string): string {
  if (!cssText.includes(HOVER) && !MEDIA_SELECTOR.test(cssText)) {
    return cssText;
  }

  let result = '';
  // Start of the prelude or statement being scanned.
  let segmentStart = 0;
  let parenDepth = 0;
  let i = 0;
  const flushSegment = (end: number, isRulePrelude: boolean) => {
    result += rewriteSegment(cssText.slice(segmentStart, end), isRulePrelude);
    result += cssText[end] ?? '';
    segmentStart = end + 1;
  };

  while (i < cssText.length) {
    const char = cssText[i];
    if (char === '/' && cssText[i + 1] === '*') {
      const end = skipComment(cssText, i);
      // A comment before a rule belongs to no selector.
      if (cssText.slice(segmentStart, i).trim() === '') {
        result += cssText.slice(segmentStart, end);
        segmentStart = end;
      }
      i = end;
      continue;
    }
    if (char === '"' || char === "'") {
      i = skipString(cssText, i);
      continue;
    }
    if (char === '\\') {
      i += 2;
      continue;
    }
    if (char === '(') {
      parenDepth++;
    } else if (char === ')') {
      if (parenDepth > 0) parenDepth--;
    } else if (parenDepth === 0) {
      if (char === '{') {
        const segment = cssText.slice(segmentStart, i).trimStart();
        if (segment.startsWith('--') && segment.includes(':')) {
          // A custom property whose value is a `{}` block, not a rule.
          i = skipBlock(cssText, i);
          continue;
        }
        flushSegment(i, true);
      } else if (char === ';' || char === '}') {
        flushSegment(i, false);
      }
    }
    i++;
  }
  if (segmentStart < cssText.length) {
    result += rewriteSegment(cssText.slice(segmentStart), false);
  }
  return result;
}
