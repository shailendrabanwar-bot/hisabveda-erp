import { InvoiceItem, ItemMaster, JewelleryMetalType, MakingChargeType } from '../types';

export const JEWELLERY_METAL_TYPES: JewelleryMetalType[] = ['Gold', 'Silver', 'Diamond', 'Platinum'];

export const JEWELLERY_PURITY_PRESETS: string[] = [
  '24K',
  '22K (916)',
  '18K',
  '999 Silver',
  '925 Sterling',
  '950 Platinum',
];

export const roundGrams = (val: number): number => {
  const num = Number(val) || 0;
  return Math.max(0, Math.round(num * 1000) / 1000);
};

export const roundMoney = (val: number): number => {
  const num = Number(val) || 0;
  return Math.round(num * 100) / 100;
};

export const computeNetWeightGrams = (grossWeight?: number, stoneWeight?: number): number => {
  const gross = Math.max(0, Number(grossWeight) || 0);
  const stone = Math.max(0, Number(stoneWeight) || 0);
  return roundGrams(Math.max(0, gross - stone));
};

export const sanitizeHuidNumber = (raw: string): string => {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .slice(0, 6);
};

export const formatGrams = (grams?: number): string => {
  const num = Number(grams) || 0;
  return `${num.toFixed(3)}g`;
};

export interface JewelleryRateBoard {
  gold24k: number;
  gold22k: number;
  gold18k: number;
  silver: number;
  platinum: number;
}

export function resolveRateFromBoard(
  board: JewelleryRateBoard,
  metalType?: JewelleryMetalType | string,
  purity?: string
): number {
  const m = (metalType || '').toLowerCase();
  const p = (purity || '').toLowerCase();

  if (m === 'silver' || p.includes('silver') || p.includes('999') || p.includes('925')) {
    return Number(board.silver) || 0;
  }
  if (m === 'platinum' || p.includes('plat') || p.includes('950')) {
    return Number(board.platinum) || 0;
  }
  if (p.includes('24k') || p.includes('995')) {
    return Number(board.gold24k) || 0;
  }
  if (p.includes('18k') || p.includes('750')) {
    return Number(board.gold18k) || 0;
  }
  if (m === 'gold' || m === 'diamond' || p.includes('22k') || p.includes('916')) {
    return Number(board.gold22k) || 0;
  }
  return 0;
}

export function computeMakingChargesAmount(params: {
  netWeightGrams: number;
  metalRatePerGram: number;
  makingChargeType?: MakingChargeType;
  makingChargeValue?: number;
}): number {
  const netWt = Math.max(0, Number(params.netWeightGrams) || 0);
  const rate = Math.max(0, Number(params.metalRatePerGram) || 0);
  const makingVal = Math.max(0, Number(params.makingChargeValue) || 0);
  if (makingVal <= 0) return 0;
  if (params.makingChargeType === 'PERCENT') {
    const metalVal = netWt * rate;
    return roundMoney((metalVal * makingVal) / 100);
  }
  return roundMoney(netWt * makingVal);
}

export function computeJewelleryLinePricing(line: Partial<InvoiceItem>): {
  netWeightGrams: number;
  metalValue: number;
  makingChargesAmount: number;
  lineUnitRate: number;
} {
  const netWeightGrams =
    line.grossWeightGrams !== undefined && line.grossWeightGrams > 0
      ? computeNetWeightGrams(line.grossWeightGrams, line.stoneWeightGrams)
      : roundGrams(Number(line.netWeightGrams) || 0);
  const metalRatePerGram = Math.max(0, Number(line.metalRatePerGram) || 0);
  const metalValue = roundMoney(netWeightGrams * metalRatePerGram);
  const makingChargesAmount = computeMakingChargesAmount({
    netWeightGrams,
    metalRatePerGram,
    makingChargeType: line.makingChargeType || 'PER_GRAM',
    makingChargeValue: line.makingChargeValue || 0,
  });
  return {
    netWeightGrams,
    metalValue,
    makingChargesAmount,
    lineUnitRate: roundMoney(metalValue + makingChargesAmount),
  };
}

export function hasJewelleryItemSpecs(item?: Partial<ItemMaster> | Partial<InvoiceItem> | null): boolean {
  if (!item) return false;
  return Boolean(
    item.metalType ||
      item.purity ||
      item.huidNumber ||
      (Number(item.grossWeightGrams) || 0) > 0 ||
      (Number(item.netWeightGrams) || 0) > 0 ||
      (Number((item as Partial<InvoiceItem>).makingChargesAmount) || 0) > 0
  );
}
