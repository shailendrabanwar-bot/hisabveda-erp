import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

export type PdfPaperSize = 'A4' | 'A5' | 'Letter' | 'Legal' | 'Thermal-3inch' | 'Thermal-58mm';
export type PdfMarginMode = 'compact' | 'standard' | 'wide';

export interface PdfExportOptions {
  filename: string;
  orientation?: 'portrait' | 'landscape';
  paperSize?: PdfPaperSize;
  marginMode?: PdfMarginMode;
  title?: string;
  scale?: number;
}

const UNSUPPORTED_COLOR_REGEX = /(?:oklch|oklab|color-mix|lab|lch|color)\s*\(/i;

// Reusable 1x1 2D canvas context to convert ANY valid CSS color into guaranteed sRGB integers via getImageData
let colorResolverCtx: CanvasRenderingContext2D | null = null;
function getColorResolverContext(): CanvasRenderingContext2D | null {
  if (colorResolverCtx) return colorResolverCtx;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = 1;
  colorResolverCtx = c.getContext('2d', { willReadFrequently: true });
  return colorResolverCtx;
}

const colorResolutionCache = new Map<string, string>();

/**
 * Expands `var(--foo[, fallback])` references inside a CSS expression against the provided style map.
 */
function expandCssVariables(
  expr: string,
  rootStyles: CSSStyleDeclaration | null,
  nodeStyles?: CSSStyleDeclaration | null
): string {
  if (!expr || !expr.includes('var(')) return expr;
  let current = expr;
  for (let pass = 0; pass < 5; pass++) {
    if (!current.includes('var(')) break;
    const next = current.replace(
      /var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]+))?\)/g,
      (_match, varName: string, fb?: string) => {
        const fromNode = nodeStyles?.getPropertyValue(varName)?.trim();
        const fromRoot = rootStyles?.getPropertyValue(varName)?.trim();
        return fromNode || fromRoot || fb?.trim() || 'transparent';
      }
    );
    if (next === current) break;
    current = next;
  }
  return current;
}

/**
 * Converts any single CSS color expression (including oklch, oklab, lab, lch, color-mix, color(srgb ...))
 * into a strict sRGB `rgb(...)` or `rgba(...)` string that html2canvas@1.4 can always parse safely.
 */
function resolveColorExpressionToRgb(
  expr: string,
  fallback = 'rgb(15, 23, 42)',
  rootStyles: CSSStyleDeclaration | null = null,
  nodeStyles: CSSStyleDeclaration | null = null
): string {
  const trimmed = (expr || '').trim();
  if (!trimmed) return fallback;
  if (trimmed.toLowerCase() === 'transparent') return 'rgba(0, 0, 0, 0)';
  if (trimmed.toLowerCase() === 'none') return 'none';

  const expanded = trimmed.includes('var(')
    ? expandCssVariables(trimmed, rootStyles, nodeStyles)
    : trimmed;

  // Already a safe hex or rgb/rgba string
  if (
    /^#[0-9a-f]{3,8}$/i.test(expanded) ||
    /^rgba?\(\s*[\d.\s,/%]+\)$/i.test(expanded)
  ) {
    return expanded;
  }

  const cacheKey = expanded;
  const cached = colorResolutionCache.get(cacheKey);
  if (cached) return cached;

  const sampleViaCanvas = (candidate: string): string | null => {
    const ctx = getColorResolverContext();
    if (!ctx) return null;
    try {
      // Sentinel 1 & 2 check so invalid expressions don't silently return #000000
      ctx.fillStyle = '#010203';
      ctx.fillStyle = candidate;
      const after1 = ctx.fillStyle;
      ctx.fillStyle = '#fe0405';
      ctx.fillStyle = candidate;
      const after2 = ctx.fillStyle;
      if (after1 !== after2) return null;

      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = candidate;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      if (a === 0) return 'rgba(0, 0, 0, 0)';
      if (a === 255) return `rgb(${r}, ${g}, ${b})`;
      return `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`;
    } catch {
      return null;
    }
  };

  // 1. Direct canvas rasterization of the expression -> exact RGBA bytes
  const directSampled = sampleViaCanvas(expanded);
  if (directSampled) {
    colorResolutionCache.set(cacheKey, directSampled);
    return directSampled;
  }

  // 2. Fallback via browser CSS engine probe, then sample via canvas if computed color uses CSS Color 4
  if (typeof document !== 'undefined' && document.body) {
    try {
      const probe = document.createElement('span');
      probe.style.display = 'none';
      probe.style.color = expanded;
      document.body.appendChild(probe);
      const computed = window.getComputedStyle(probe).color;
      document.body.removeChild(probe);
      if (computed) {
        if (!UNSUPPORTED_COLOR_REGEX.test(computed)) {
          colorResolutionCache.set(cacheKey, computed);
          return computed;
        }
        const computedSampled = sampleViaCanvas(computed);
        if (computedSampled) {
          colorResolutionCache.set(cacheKey, computedSampled);
          return computedSampled;
        }
      }
    } catch {
      // Fall through to safe fallback
    }
  }

  colorResolutionCache.set(cacheKey, fallback);
  return fallback;
}

/**
 * Replaces balanced CSS function calls like oklch(...), oklab(...), lab(...), lch(...), color-mix(...), color(...)
 * inside raw CSS text with html2canvas-safe sRGB values, and removes `in oklch`/`in oklab` gradient hints.
 */
function sanitizeCssColorFunctions(
  cssText: string,
  rootStyles: CSSStyleDeclaration | null = null,
  nodeStyles: CSSStyleDeclaration | null = null
): string {
  if (!cssText) return cssText;

  // Strip CSS Color 4 interpolation hints in gradients (e.g. `linear-gradient(to right in oklab, ...)` -> `linear-gradient(to right, ...)`)
  let text = cssText.replace(/\s+in\s+(?:oklch|oklab|lab|lch|srgb|hsl|hwb)(?:\s+(?:shorter|longer|increasing|decreasing)\s+hue)?/gi, '');

  if (!UNSUPPORTED_COLOR_REGEX.test(text)) return text;

  const targets = ['oklch(', 'oklab(', 'color-mix(', 'color(', 'lab(', 'lch('];

  // Up to 2 passes to guarantee zero nested or residual modern color functions remain
  for (let pass = 0; pass < 2; pass++) {
    if (!UNSUPPORTED_COLOR_REGEX.test(text)) break;
    let result = '';
    let i = 0;
    const lower = text.toLowerCase();

    while (i < text.length) {
      let matchedPrefixLen = 0;
      for (const prefix of targets) {
        if (lower.startsWith(prefix, i)) {
          const prevChar = i > 0 ? lower[i - 1] : ' ';
          if (!/[a-z0-9_-]/.test(prevChar)) {
            matchedPrefixLen = prefix.length;
            break;
          }
        }
      }

      if (matchedPrefixLen === 0) {
        result += text[i];
        i++;
        continue;
      }

      let depth = 1;
      let j = i + matchedPrefixLen;
      while (j < text.length && depth > 0) {
        if (text[j] === '(') depth++;
        else if (text[j] === ')') depth--;
        j++;
      }

      const fullExpr = text.slice(i, j);
      // Skip non-color functions like `color-scheme` (handled by prevChar check, already safe)
      result += resolveColorExpressionToRgb(fullExpr, 'rgb(15, 23, 42)', rootStyles, nodeStyles);
      i = j;
    }
    text = result;
  }

  return text;
}

const SAFE_COLOR_PROPS = [
  'color',
  'backgroundColor',
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
  'outlineColor',
  'textDecorationColor',
  'caretColor',
  'accentColor',
  'columnRuleColor',
  'fill',
  'stroke',
  'stopColor',
  'floodColor',
  'lightingColor',
] as const;

/**
 * Collects all document CSS rules, preserves Tailwind v4 @property defaults (such as --tw-border-style: solid),
 * rewrites unsupported color functions (oklch/oklab/color-mix/color) into standard sRGB inside the html2canvas cloned document,
 * enforces crisp table borders & layout safety rules, and inlines computed sRGB colors/borders onto HTML & SVG nodes.
 */
function sanitizeClonedDocumentStyles(
  clonedDoc: Document,
  origElement: HTMLElement,
  clonedElement: HTMLElement,
  isThermal: boolean
): void {
  const rootStyles = typeof window !== 'undefined' ? window.getComputedStyle(document.documentElement) : null;
  const isExecutiveInvoice =
    origElement.classList.contains('hv-executive-invoice') ||
    Boolean(origElement.querySelector('.hv-executive-invoice'));

  // 1. Collect all active stylesheet rules from the live document and extract @property initial-values
  const collectedCssChunks: string[] = [];
  const propertyDefaults = new Map<string, string>([
    ['--tw-border-style', 'solid'],
    ['--tw-outline-style', 'solid'],
  ]);

  try {
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        const rules = sheet.cssRules;
        if (!rules) continue;
        for (const rule of Array.from(rules)) {
          const ruleText = rule.cssText || '';
          if (ruleText.startsWith('@property')) {
            const propMatch = ruleText.match(
              /@property\s+(--[a-zA-Z0-9_-]+)\s*\{[^}]*initial-value\s*:\s*([^;\}]+)/i
            );
            if (propMatch && propMatch[1] && propMatch[2]) {
              const propName = propMatch[1].trim();
              const propVal = propMatch[2].trim();
              if (propVal && !UNSUPPORTED_COLOR_REGEX.test(propVal)) {
                propertyDefaults.set(propName, propVal);
              }
            }
            continue;
          }
          collectedCssChunks.push(ruleText);
        }
      } catch {
        // Ignore cross-origin sheets (like Google Fonts if any)
      }
    }
  } catch {
    // Ignore stylesheet enumeration error
  }

  const propertyVarsCss = Array.from(propertyDefaults.entries())
    .map(([k, v]) => `${k}: ${v};`)
    .join(' ');

  const pdfExportFixCss = `
:root, *, ::before, ::after {
  ${propertyVarsCss}
}
.hv-pdf-capture-root,
.hv-pdf-capture-root *,
.hv-pdf-capture-root *::before,
.hv-pdf-capture-root *::after {
  --tw-border-style: solid !important;
  box-sizing: border-box !important;
  min-width: 0;
}
.hv-pdf-capture-root .grid,
.hv-pdf-capture-root .flex {
  max-width: 100% !important;
}
.hv-pdf-capture-root .overflow-x-auto,
.hv-pdf-capture-root .overflow-auto,
.hv-pdf-capture-root .overflow-hidden {
  overflow: visible !important;
  max-width: 100% !important;
}
.hv-pdf-capture-root table {
  border-collapse: collapse !important;
  width: 100% !important;
  max-width: 100% !important;
}
.hv-pdf-capture-root th,
.hv-pdf-capture-root td {
  overflow-wrap: break-word;
  word-break: break-word;
}
${
  isThermal
    ? ''
    : isExecutiveInvoice
    ? `
.hv-pdf-capture-root .hv-executive-invoice table {
  border: none !important;
  border-collapse: collapse !important;
}
.hv-pdf-capture-root .hv-executive-invoice table thead th {
  border: none !important;
}
.hv-pdf-capture-root .hv-executive-invoice table tbody tr td {
  border-top: none !important;
  border-left: none !important;
  border-right: none !important;
  border-bottom: 1px solid #e2e8f0 !important;
}
.hv-pdf-capture-root .hv-executive-invoice table tbody tr:last-child td {
  border-bottom: none !important;
}
.hv-pdf-capture-root .hv-executive-invoice table tfoot td {
  border-top: 1px solid #cbd5e1 !important;
  border-left: none !important;
  border-right: none !important;
  border-bottom: none !important;
}
`
    : `
.hv-pdf-capture-root table {
  border: 1px solid #64748b !important;
  border-collapse: collapse !important;
}
.hv-pdf-capture-root table th,
.hv-pdf-capture-root table td {
  border: 1px solid #64748b !important;
}
.hv-pdf-capture-root table thead th {
  border: 1px solid #64748b !important;
}
.hv-pdf-capture-root [class*="border-slate-"],
.hv-pdf-capture-root [class*="border-gray-"] {
  border-color: #64748b !important;
}
`
}`.trim();

  if (collectedCssChunks.length > 0) {
    // Remove existing <style> and stylesheet <link> in clonedDoc so html2canvas never parses raw oklch() rules
    clonedDoc.querySelectorAll('style, link[rel="stylesheet"]').forEach((node) => {
      node.parentNode?.removeChild(node);
    });

    const sanitizedCss = sanitizeCssColorFunctions(collectedCssChunks.join('\n'), rootStyles, null);
    const safeStyleEl = clonedDoc.createElement('style');
    safeStyleEl.textContent = `${sanitizedCss}\n${pdfExportFixCss}`;
    clonedDoc.head.appendChild(safeStyleEl);
  } else {
    clonedDoc.querySelectorAll('style').forEach((styleEl) => {
      if (styleEl.textContent) {
        styleEl.textContent = sanitizeCssColorFunctions(styleEl.textContent, rootStyles, null);
      }
    });
    const safeStyleEl = clonedDoc.createElement('style');
    safeStyleEl.textContent = pdfExportFixCss;
    clonedDoc.head.appendChild(safeStyleEl);
  }

  // 2. Sanitize CSS custom properties (--*) declared on :root / body so var() resolution inside clonedDoc never produces oklch()
  try {
    for (const rootTarget of [clonedDoc.documentElement, clonedDoc.body]) {
      if (!rootTarget?.style) continue;
      for (let i = 0; i < rootTarget.style.length; i++) {
        const prop = rootTarget.style[i];
        if (prop && prop.startsWith('--')) {
          const val = rootTarget.style.getPropertyValue(prop);
          if (val && UNSUPPORTED_COLOR_REGEX.test(val)) {
            rootTarget.style.setProperty(prop, sanitizeCssColorFunctions(val, rootStyles, null));
          }
        }
      }
      rootTarget.style.setProperty('--tw-border-style', 'solid');
    }
  } catch {
    // Non-fatal
  }

  // 3. Inline resolved sRGB colors & active borders directly on EVERY HTML & SVG node inside the printable target
  try {
    const origNodes: Element[] = [origElement, ...Array.from(origElement.querySelectorAll('*'))];
    const clonedNodes: Element[] = [clonedElement, ...Array.from(clonedElement.querySelectorAll('*'))];

    const count = Math.min(origNodes.length, clonedNodes.length);
    for (let idx = 0; idx < count; idx++) {
      const origNode = origNodes[idx];
      const cloneNode = clonedNodes[idx] as HTMLElement | SVGElement;
      if (!cloneNode) continue;

      // Clean inline style="" attribute text if it contains oklch/oklab/color-mix/color()
      const inlineStyleAttr = cloneNode.getAttribute('style');
      if (inlineStyleAttr && UNSUPPORTED_COLOR_REGEX.test(inlineStyleAttr)) {
        cloneNode.setAttribute('style', sanitizeCssColorFunctions(inlineStyleAttr, rootStyles, null));
      }

      // Clean SVG presentation attributes (fill, stroke, stop-color) if any use modern color functions
      for (const svgAttr of ['fill', 'stroke', 'stop-color', 'flood-color', 'lighting-color']) {
        const attrVal = cloneNode.getAttribute(svgAttr);
        if (attrVal && UNSUPPORTED_COLOR_REGEX.test(attrVal)) {
          cloneNode.setAttribute(svgAttr, resolveColorExpressionToRgb(attrVal, 'rgb(15, 23, 42)', rootStyles, null));
        }
      }

      if (!cloneNode.style) continue;

      const cs = window.getComputedStyle(origNode);

      // Sanitize any element-scoped custom properties (--*)
      for (let p = 0; p < cloneNode.style.length; p++) {
        const propName = cloneNode.style[p];
        if (propName && propName.startsWith('--')) {
          const propVal = cloneNode.style.getPropertyValue(propName);
          if (propVal && UNSUPPORTED_COLOR_REGEX.test(propVal)) {
            cloneNode.style.setProperty(propName, sanitizeCssColorFunctions(propVal, rootStyles, cs));
          }
        }
      }

      // Force sRGB values for all color-bearing properties on both HTML & SVG nodes
      for (const prop of SAFE_COLOR_PROPS) {
        const val = (cs as unknown as Record<string, string>)[prop];
        if (!val || val === 'none' || val === 'normal' || val === 'auto') continue;
        if (UNSUPPORTED_COLOR_REGEX.test(val)) {
          (cloneNode.style as unknown as Record<string, string>)[prop] = resolveColorExpressionToRgb(
            val,
            prop === 'backgroundColor' ? 'rgba(0, 0, 0, 0)' : 'rgb(15, 23, 42)',
            rootStyles,
            cs
          );
        }
      }

      // Explicitly preserve active borders (Tailwind v4 relies on @property --tw-border-style)
      const borderSides = [
        ['borderTopWidth', 'borderTopStyle', 'borderTopColor'],
        ['borderRightWidth', 'borderRightStyle', 'borderRightColor'],
        ['borderBottomWidth', 'borderBottomStyle', 'borderBottomColor'],
        ['borderLeftWidth', 'borderLeftStyle', 'borderLeftColor'],
      ] as const;

      for (const [wProp, sProp, cProp] of borderSides) {
        const wVal = cs[wProp];
        const sVal = cs[sProp];
        if (wVal && wVal !== '0px' && sVal && sVal !== 'none') {
          cloneNode.style[wProp] = wVal;
          cloneNode.style[sProp] = sVal;
          const rawColor = cs[cProp];
          cloneNode.style[cProp] = UNSUPPORTED_COLOR_REGEX.test(rawColor)
            ? resolveColorExpressionToRgb(rawColor, 'rgb(203, 213, 225)', rootStyles, cs)
            : rawColor || 'rgb(203, 213, 225)';
        }
      }

      if (cloneNode.tagName === 'TABLE') {
        cloneNode.style.borderCollapse = 'collapse';
      }

      if (cs.boxShadow && UNSUPPORTED_COLOR_REGEX.test(cs.boxShadow)) {
        cloneNode.style.boxShadow = sanitizeCssColorFunctions(cs.boxShadow, rootStyles, cs);
        if (UNSUPPORTED_COLOR_REGEX.test(cloneNode.style.boxShadow)) {
          cloneNode.style.boxShadow = 'none';
        }
      }
      if (cs.textShadow && UNSUPPORTED_COLOR_REGEX.test(cs.textShadow)) {
        cloneNode.style.textShadow = 'none';
      }
      if (
        cs.backgroundImage &&
        (UNSUPPORTED_COLOR_REGEX.test(cs.backgroundImage) || /\s+in\s+(?:oklch|oklab|lab|lch)/i.test(cs.backgroundImage))
      ) {
        cloneNode.style.backgroundImage = sanitizeCssColorFunctions(cs.backgroundImage, rootStyles, cs);
        if (UNSUPPORTED_COLOR_REGEX.test(cloneNode.style.backgroundImage)) {
          cloneNode.style.backgroundImage = 'none';
        }
      }
    }
  } catch {
    // Non-fatal fallback
  }
}

function getTargetCaptureWidthPx(paperSize: PdfPaperSize, isLandscape: boolean): number {
  if (paperSize === 'Thermal-3inch') return 340;
  if (paperSize === 'Thermal-58mm') return 250;
  if (paperSize === 'A5') return isLandscape ? 794 : 559;
  if (paperSize === 'Letter') return isLandscape ? 1056 : 816;
  if (paperSize === 'Legal') return isLandscape ? 1344 : 816;
  return isLandscape ? 1123 : 794;
}

/**
 * Exports any DOM element directly into a real, high-resolution PDF document file.
 * Supports A4, A5, US Letter, Legal, and 80mm / 58mm Thermal POS slips, with Tailwind v4 color & border safety.
 */
export async function exportElementToPdf(
  elementIdOrEl: string | HTMLElement,
  options: PdfExportOptions
): Promise<boolean> {
  try {
    const element = typeof elementIdOrEl === 'string'
      ? document.getElementById(elementIdOrEl)
      : elementIdOrEl;

    if (!element) {
      console.error(`exportElementToPdf: Element not found: ${elementIdOrEl}`);
      return false;
    }

    const paperSize: PdfPaperSize = options.paperSize || 'A4';
    const orientation = options.orientation || 'portrait';
    const isLandscape = orientation === 'landscape';
    const marginMode = options.marginMode || 'standard';
    const isThermal = paperSize === 'Thermal-3inch' || paperSize === 'Thermal-58mm';
    const captureWidthPx = getTargetCaptureWidthPx(paperSize, isLandscape);

    const marginMm = isThermal
      ? 2
      : marginMode === 'compact'
      ? 8
      : marginMode === 'wide'
      ? 16
      : 12;

    const canvas = await html2canvas(element, {
      scale: options.scale || 2,
      useCORS: true,
      allowTaint: true,
      logging: false,
      backgroundColor: '#ffffff',
      width: captureWidthPx,
      windowWidth: captureWidthPx,
      windowHeight: Math.max(element.scrollHeight, element.offsetHeight, 900),
      x: 0,
      y: 0,
      scrollX: 0,
      scrollY: 0,
      onclone: (clonedDoc, clonedEl) => {
        const clonedTarget = (clonedEl as HTMLElement | null) || (
          typeof elementIdOrEl === 'string'
            ? clonedDoc.getElementById(elementIdOrEl)
            : (element.id ? clonedDoc.getElementById(element.id) : null)
        );

        const targetEl = clonedTarget || clonedDoc.body;
        if (targetEl) {
          // Configure cloned root viewport to exact target paper width with zero page offsets
          clonedDoc.documentElement.style.margin = '0';
          clonedDoc.documentElement.style.padding = '0';
          clonedDoc.documentElement.style.width = `${captureWidthPx}px`;
          clonedDoc.documentElement.style.maxWidth = `${captureWidthPx}px`;
          clonedDoc.documentElement.style.overflow = 'visible';
          clonedDoc.documentElement.style.background = '#ffffff';

          clonedDoc.body.style.margin = '0';
          clonedDoc.body.style.padding = '0';
          clonedDoc.body.style.width = `${captureWidthPx}px`;
          clonedDoc.body.style.maxWidth = `${captureWidthPx}px`;
          clonedDoc.body.style.minWidth = `${captureWidthPx}px`;
          clonedDoc.body.style.overflow = 'visible';
          clonedDoc.body.style.background = '#ffffff';

          // Unwrap every modal/scroll/flex ancestor so targetEl renders cleanly at (0,0) with full captureWidthPx
          let currentNode: HTMLElement | null = targetEl;
          while (currentNode && currentNode.parentElement && currentNode !== clonedDoc.body) {
            const parent = currentNode.parentElement;
            Array.from(parent.children).forEach((sibling) => {
              if (sibling !== currentNode && (sibling as HTMLElement).style) {
                (sibling as HTMLElement).style.display = 'none';
              }
            });
            if (parent !== clonedDoc.body) {
              parent.style.position = 'static';
              parent.style.display = 'block';
              parent.style.width = '100%';
              parent.style.maxWidth = 'none';
              parent.style.minWidth = '0';
              parent.style.height = 'auto';
              parent.style.maxHeight = 'none';
              parent.style.overflow = 'visible';
              parent.style.padding = '0';
              parent.style.margin = '0';
              parent.style.border = 'none';
              parent.style.borderRadius = '0';
              parent.style.boxShadow = 'none';
              parent.style.transform = 'none';
              parent.style.background = 'transparent';
            }
            currentNode = parent;
          }

          targetEl.querySelectorAll('.no-print, .print\\:hidden').forEach((el) => {
            (el as HTMLElement).style.display = 'none';
          });

          sanitizeClonedDocumentStyles(clonedDoc, element, targetEl, isThermal);

          // Apply final crisp capture frame styling on targetEl AFTER computed-style pass
          targetEl.classList.add('hv-pdf-capture-root');
          if (isThermal) targetEl.classList.add('hv-pdf-thermal');
          targetEl.style.position = 'relative';
          targetEl.style.width = `${captureWidthPx}px`;
          targetEl.style.maxWidth = `${captureWidthPx}px`;
          targetEl.style.minWidth = `${captureWidthPx}px`;
          targetEl.style.boxSizing = 'border-box';
          targetEl.style.margin = '0';
          targetEl.style.padding = isThermal
            ? '10px 12px'
            : marginMode === 'compact'
            ? '16px 20px'
            : marginMode === 'wide'
            ? '24px 32px'
            : '20px 28px';
          targetEl.style.transform = 'none';
          targetEl.style.maxHeight = 'none';
          targetEl.style.height = 'auto';
          targetEl.style.overflow = 'visible';
          targetEl.style.boxShadow = 'none';
          targetEl.style.backgroundColor = '#ffffff';
        }
      }
    });

    if (!canvas.width || !canvas.height) {
      throw new Error('Canvas rendering produced zero-dimension output');
    }

    const imgData = canvas.toDataURL('image/jpeg', 0.96);

    let pdfPageWidth = 210;
    let pdfPageHeight = 297;
    let pdfFormat: string | [number, number] = 'a4';

    if (paperSize === 'A5') {
      pdfPageWidth = isLandscape ? 210 : 148;
      pdfPageHeight = isLandscape ? 148 : 210;
      pdfFormat = 'a5';
    } else if (paperSize === 'Letter') {
      pdfPageWidth = isLandscape ? 279.4 : 215.9;
      pdfPageHeight = isLandscape ? 215.9 : 279.4;
      pdfFormat = 'letter';
    } else if (paperSize === 'Legal') {
      pdfPageWidth = isLandscape ? 355.6 : 215.9;
      pdfPageHeight = isLandscape ? 215.9 : 355.6;
      pdfFormat = 'legal';
    } else if (paperSize === 'Thermal-3inch') {
      pdfPageWidth = 80;
      const contentWidth = pdfPageWidth - marginMm * 2;
      const calcH = (canvas.height * contentWidth) / canvas.width + marginMm * 2;
      pdfPageHeight = Math.max(120, calcH);
      pdfFormat = [pdfPageWidth, pdfPageHeight];
    } else if (paperSize === 'Thermal-58mm') {
      pdfPageWidth = 58;
      const contentWidth = pdfPageWidth - marginMm * 2;
      const calcH = (canvas.height * contentWidth) / canvas.width + marginMm * 2;
      pdfPageHeight = Math.max(100, calcH);
      pdfFormat = [pdfPageWidth, pdfPageHeight];
    } else {
      pdfPageWidth = isLandscape ? 297 : 210;
      pdfPageHeight = isLandscape ? 210 : 297;
      pdfFormat = 'a4';
    }

    const pdf = new jsPDF({
      orientation: paperSize.startsWith('Thermal') ? 'portrait' : orientation,
      unit: 'mm',
      format: pdfFormat,
      compress: true
    });

    const printableWidth = pdfPageWidth - marginMm * 2;
    const printableHeight = pdfPageHeight - marginMm * 2;
    const imgHeight = (canvas.height * printableWidth) / canvas.width;

    if (paperSize.startsWith('Thermal')) {
      pdf.addImage(imgData, 'JPEG', marginMm, marginMm, printableWidth, imgHeight, undefined, 'FAST');
    } else {
      let heightLeft = imgHeight;
      let pageOffset = 0;

      pdf.addImage(imgData, 'JPEG', marginMm, marginMm, printableWidth, imgHeight, undefined, 'FAST');
      heightLeft -= printableHeight;

      while (heightLeft > 2) {
        pageOffset -= printableHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', marginMm, marginMm + pageOffset, printableWidth, imgHeight, undefined, 'FAST');
        heightLeft -= printableHeight;
      }
    }

    const cleanFilename = (options.filename || 'HisabVeda_Document')
      .replace(/[^a-zA-Z0-9_\-\u0900-\u097F]/g, '_')
      .substring(0, 80);

    const finalName = cleanFilename.toLowerCase().endsWith('.pdf')
      ? cleanFilename
      : `${cleanFilename}.pdf`;

    pdf.save(finalName);
    return true;
  } catch (error) {
    console.error('Failed to export PDF via jsPDF/html2canvas:', error);
    return false;
  }
}

/**
 * Backward-compatible alias for A4 PDF export
 */
export async function exportElementToA4Pdf(
  elementIdOrEl: string | HTMLElement,
  options: PdfExportOptions
): Promise<boolean> {
  return exportElementToPdf(elementIdOrEl, options);
}
