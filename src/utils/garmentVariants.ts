import { ItemMaster } from '../types';
import { generateEan13Barcode } from './inventoryBatches';

export const APPAREL_SIZE_CHIPS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Free Size'] as const;
export const FOOTWEAR_SIZE_CHIPS = ['6', '7', '8', '9', '10', '11'] as const;
export const ALL_QUICK_SIZE_CHIPS = [...APPAREL_SIZE_CHIPS, ...FOOTWEAR_SIZE_CHIPS] as const;

export const COMMON_COLOR_CHIPS = [
  'Black',
  'White',
  'Red',
  'Blue',
  'Navy',
  'Green',
  'Grey',
  'Beige',
  'Maroon',
  'Yellow',
  'Pink',
  'Brown',
] as const;

/**
 * Normalize a token for SKU codes, e.g. "Navy Blue" -> "NAVYBLUE", "Free Size" -> "FREESIZE"
 */
function sanitizeSkuSegment(raw?: string, maxLen = 10): string {
  const clean = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '');
  return clean.slice(0, maxLen);
}

/**
 * Build a human-readable variant SKU code like "SHIRT-RED-L" or "ART502-BLUE-XL"
 */
export function buildVariantSkuCode(params: {
  name?: string;
  articleStyleNo?: string;
  color?: string;
  size?: string;
}): string {
  const base =
    sanitizeSkuSegment(params.articleStyleNo, 10) ||
    sanitizeSkuSegment(params.name, 10) ||
    'ITEM';
  const col = sanitizeSkuSegment(params.color, 8);
  const sz = sanitizeSkuSegment(params.size, 8);
  return [base, col, sz].filter(Boolean).join('-');
}

/**
 * Generate a distinct deterministic EAN-13 barcode for a specific garment/footwear variant.
 */
export function generateVariantBarcode(params: {
  name: string;
  articleStyleNo?: string;
  color?: string;
  size?: string;
  existingBarcodes?: Set<string>;
}): string {
  const seedBase = [
    params.name.trim().toLowerCase(),
    (params.articleStyleNo || '').trim().toLowerCase(),
    (params.color || '').trim().toLowerCase(),
    (params.size || '').trim().toLowerCase(),
  ].join('::');

  let candidate = generateEan13Barcode(seedBase);
  let salt = 1;
  while (params.existingBarcodes?.has(candidate)) {
    candidate = generateEan13Barcode(`${seedBase}::${salt}`);
    salt += 1;
  }
  return candidate;
}

/**
 * Format compact variant summary e.g. "Size: L • Color: Red"
 */
export function formatVariantBadgeText(item: {
  variantSize?: string;
  variantColor?: string;
  articleStyleNo?: string;
  fabricMaterial?: string;
}): string {
  return [
    item.variantSize ? `Size: ${item.variantSize}` : '',
    item.variantColor ? `Color: ${item.variantColor}` : '',
    item.articleStyleNo ? `Style: ${item.articleStyleNo}` : '',
  ]
    .filter(Boolean)
    .join(' • ');
}

export interface VariantMatrixGroup {
  groupKey: string;
  title: string;
  brand?: string;
  articleStyleNo?: string;
  fabricMaterial?: string;
  category?: string;
  sizes: string[];
  colors: string[];
  totalStock: number;
  items: ItemMaster[];
  // Keyed by `${color}:::${size}`
  cellMap: Map<string, ItemMaster[]>;
}

const SIZE_SORT_ORDER = new Map<string, number>([
  ['XS', 1],
  ['S', 2],
  ['M', 3],
  ['L', 4],
  ['XL', 5],
  ['XXL', 6],
  ['3XL', 7],
  ['FREE SIZE', 8],
  ['5', 15],
  ['6', 16],
  ['7', 17],
  ['8', 18],
  ['9', 19],
  ['10', 20],
  ['11', 21],
  ['12', 22],
]);

export function sortVariantSizes(sizes: string[]): string[] {
  return [...sizes].sort((a, b) => {
    const ka = SIZE_SORT_ORDER.get(a.trim().toUpperCase()) ?? 100;
    const kb = SIZE_SORT_ORDER.get(b.trim().toUpperCase()) ?? 100;
    if (ka !== kb) return ka - kb;
    return a.localeCompare(b, undefined, { numeric: true });
  });
}

/**
 * Group inventory items that share a garment/footwear style (Article/Style No. or base item name)
 * into a Color (rows) x Size (columns) stock matrix.
 */
export function buildVariantMatrixGroups(items: ItemMaster[]): VariantMatrixGroup[] {
  const variantItems = items.filter((it) =>
    Boolean(it.variantSize?.trim() || it.variantColor?.trim() || it.articleStyleNo?.trim() || it.fabricMaterial?.trim())
  );
  if (variantItems.length === 0) return [];

  const buckets = new Map<string, ItemMaster[]>();
  for (const it of variantItems) {
    const styleKey = it.articleStyleNo?.trim().toLowerCase();
    // Strip trailing " - Color - Size" or " (Color / Size)" if auto-generated
    const strippedName = it.name
      .replace(/\s*[-–]\s*[^-–]+(\s*[-–]\s*[^-–]+)?$/, '')
      .trim()
      .toLowerCase();
    const key = styleKey ? `art::${styleKey}` : `name::${strippedName || it.name.toLowerCase()}`;
    const arr = buckets.get(key) || [];
    arr.push(it);
    buckets.set(key, arr);
  }

  const groups: VariantMatrixGroup[] = [];
  for (const [groupKey, groupItems] of buckets.entries()) {
    const sizeSet = new Set<string>();
    const colorSet = new Set<string>();
    const cellMap = new Map<string, ItemMaster[]>();
    let totalStock = 0;

    const first = groupItems[0];
    // Compute common prefix if no explicit articleStyleNo
    const displayTitle = first.articleStyleNo
      ? first.name.split(' - ')[0].trim()
      : first.name.replace(/\s*[-–]\s*[^-–]+(\s*[-–]\s*[^-–]+)?$/, '').trim() || first.name;

    for (const it of groupItems) {
      const sz = it.variantSize?.trim() || 'Default';
      const col = it.variantColor?.trim() || 'Standard';
      sizeSet.add(sz);
      colorSet.add(col);
      totalStock += Number(it.currentStock || 0);
      const cellKey = `${col}:::${sz}`;
      const existing = cellMap.get(cellKey) || [];
      existing.push(it);
      cellMap.set(cellKey, existing);
    }

    groups.push({
      groupKey,
      title: displayTitle,
      brand: groupItems.find((x) => x.brand)?.brand,
      articleStyleNo: groupItems.find((x) => x.articleStyleNo)?.articleStyleNo,
      fabricMaterial: groupItems.find((x) => x.fabricMaterial)?.fabricMaterial,
      category: first.category,
      sizes: sortVariantSizes(Array.from(sizeSet)),
      colors: Array.from(colorSet).sort((a, b) => a.localeCompare(b)),
      totalStock,
      items: groupItems,
      cellMap,
    });
  }

  return groups.sort((a, b) => a.title.localeCompare(b.title));
}
