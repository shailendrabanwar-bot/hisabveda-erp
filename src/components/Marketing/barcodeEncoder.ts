/**
 * Pure TypeScript SVG Barcode Encoder (ISO/IEC 15417 Code 128B & GS1 EAN-13).
 * Zero external dependencies and zero HTML string injection.
 */

export interface EncodedBarcode {
  bars: number[]; // Alternating bar/space module widths starting with a bar
  quietZone: number;
  totalModules: number;
  humanReadable: string;
  format: 'CODE128' | 'EAN13';
  error?: string;
}

// Standard ISO/IEC 15417 Code 128 symbol bar/space width patterns (indices 0..106)
const CODE128_PATTERNS: string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312',
  '132212', '221213', '221312', '231212', '112232', '122132', '122231', '113222',
  '123122', '123221', '223211', '221132', '221231', '213212', '223112', '312131',
  '311222', '321122', '321221', '312212', '322112', '322211', '212123', '212321',
  '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121',
  '313121', '211331', '231131', '213113', '213311', '213131', '311123', '311321',
  '331121', '312113', '312311', '332111', '314111', '221411', '431111', '111224',
  '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114',
  '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112',
  '421211', '212141', '214121', '412121', '111143', '111341', '131141', '114113',
  '114311', '411113', '411311', '113141', '114131', '311141', '411131', '211412',
  '211214', '211232', '2331112',
];

const EAN_L_CODES = [
  '0001101', '0011001', '0010011', '0111101', '0100011',
  '0110001', '0101111', '0111011', '0110111', '0001011',
];

const EAN_G_CODES = [
  '0100111', '0110011', '0011011', '0100001', '0011101',
  '0111001', '0000101', '0010001', '0001001', '0010111',
];

const EAN_R_CODES = [
  '1110010', '1100110', '1101100', '1000010', '1011100',
  '1001110', '1010000', '1000100', '1001000', '1110100',
];

const EAN_PARITY = [
  'LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
  'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL',
];

export function encodeCode128B(rawValue: string): EncodedBarcode {
  const cleaned = (rawValue || '').trim();
  if (!cleaned) {
    return { bars: [], quietZone: 10, totalModules: 0, humanReadable: '', format: 'CODE128', error: 'Enter a product code or SKU' };
  }

  const sanitized = Array.from(cleaned)
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code <= 126 ? ch : '';
    })
    .join('');

  if (!sanitized) {
    return { bars: [], quietZone: 10, totalModules: 0, humanReadable: cleaned, format: 'CODE128', error: 'Use standard ASCII letters, numbers, or symbols' };
  }

  const values: number[] = [104]; // Start Code B
  let checksum = 104;
  for (let i = 0; i < sanitized.length; i++) {
    const val = sanitized.charCodeAt(i) - 32;
    values.push(val);
    checksum += val * (i + 1);
  }
  values.push(checksum % 103);
  values.push(106); // Stop pattern

  const bars: number[] = [];
  let totalModules = 0;
  for (const val of values) {
    const pat = CODE128_PATTERNS[val];
    for (let j = 0; j < pat.length; j++) {
      const w = Number(pat[j]);
      bars.push(w);
      totalModules += w;
    }
  }

  return {
    bars,
    quietZone: 10,
    totalModules: totalModules + 20,
    humanReadable: sanitized,
    format: 'CODE128',
  };
}

export function computeEan13CheckDigit(digits12: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = Number(digits12[i]);
    sum += i % 2 === 0 ? d : d * 3;
  }
  return String((10 - (sum % 10)) % 10);
}

export function encodeEan13(rawValue: string): EncodedBarcode {
  const digits = (rawValue || '').replace(/\D/g, '');
  if (digits.length < 12) {
    return {
      bars: [],
      quietZone: 9,
      totalModules: 0,
      humanReadable: digits,
      format: 'EAN13',
      error: 'Enter 12 or 13 digits for EAN-13 (check digit auto-calculated from 12 digits)',
    };
  }

  const first12 = digits.slice(0, 12);
  const full13 = first12 + computeEan13CheckDigit(first12);
  const parity = EAN_PARITY[Number(full13[0])];

  let bits = '101'; // Left guard
  for (let i = 1; i <= 6; i++) {
    const d = Number(full13[i]);
    bits += parity[i - 1] === 'L' ? EAN_L_CODES[d] : EAN_G_CODES[d];
  }
  bits += '01010'; // Center guard
  for (let i = 7; i <= 12; i++) {
    const d = Number(full13[i]);
    bits += EAN_R_CODES[d];
  }
  bits += '101'; // Right guard

  // Convert bitstring to alternating bar/space widths starting with '1'
  const bars: number[] = [];
  let count = 1;
  for (let i = 1; i < bits.length; i++) {
    if (bits[i] === bits[i - 1]) {
      count++;
    } else {
      bars.push(count);
      count = 1;
    }
  }
  bars.push(count);

  return {
    bars,
    quietZone: 9,
    totalModules: bits.length + 18,
    humanReadable: full13,
    format: 'EAN13',
  };
}

export function convertAmountToIndianWords(rawAmount: number): string {
  const amount = Math.round(Math.max(0, Number.isFinite(rawAmount) ? rawAmount : 0));
  if (amount === 0) return 'Zero Rupees Only';

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n: number): string => {
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ''}`;
  };

  const threeDigits = (n: number): string => {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    return `${h ? `${ones[h]} Hundred${rem ? ' ' : ''}` : ''}${rem ? twoDigits(rem) : ''}`;
  };

  const parts: string[] = [];
  let n = amount;
  const crore = Math.floor(n / 10000000);
  if (crore) {
    parts.push(`${threeDigits(crore)} Crore`);
    n %= 10000000;
  }
  const lakh = Math.floor(n / 100000);
  if (lakh) {
    parts.push(`${twoDigits(lakh)} Lakh`);
    n %= 100000;
  }
  const thousand = Math.floor(n / 1000);
  if (thousand) {
    parts.push(`${twoDigits(thousand)} Thousand`);
    n %= 1000;
  }
  if (n) {
    parts.push(threeDigits(n));
  }
  return `${parts.join(' ')} Rupees Only`;
}
