import { CompanyDetails, SalesInvoice } from '../types';
import { INDIAN_STATE_CODES } from './gstin';

/**
 * Official India GST e-Way Bill JSON Schema (NIC Portal Specification v1.0.0421)
 * Portal Reference: https://ewaybillgst.gov.in / https://docs.ewaybillgst.gov.in
 */

export interface EWayBillItemPayload {
  itemNo: number;
  productName: string;
  productDesc: string;
  hsnCode: number;
  quantity: number;
  qtyUnit: string; // Standard UQC: NOS, KGS, PCS, BOX, SET, MTR, LTR, etc.
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  cessRate: number;
  cessNonAdvol: number;
  taxableAmount: number;
}

export interface EWayBillDocPayload {
  userGstin: string;
  supplyType: 'O' | 'I'; // Outward / Inward
  subSupplyType: string; // 1: Supply, 2: Import, 3: Export, 4: Job Work, 5: For Own Use, 7: Sales Return, 8: Others
  subSupplyDesc: string;
  docType: 'INV' | 'BIL' | 'BOE' | 'CHL' | 'OTH';
  docNo: string;
  docDate: string; // DD/MM/YYYY
  fromGstin: string;
  fromTrdName: string;
  fromAddr1: string;
  fromAddr2: string;
  fromPlace: string;
  fromPincode: number;
  actFromStateCode: number;
  fromStateCode: number;
  toGstin: string;
  toTrdName: string;
  toAddr1: string;
  toAddr2: string;
  toPlace: string;
  toPincode: number;
  actToStateCode: number;
  toStateCode: number;
  transactionType: number; // 1: Regular, 2: Bill To - Ship To, 3: Bill From - Dispatch From, 4: Combination
  dispatchFromGSTIN: string;
  dispatchFromTradeName: string;
  shipToGSTIN: string;
  shipToTradeName: string;
  totalValue: number;
  cgstValue: number;
  sgstValue: number;
  igstValue: number;
  cessValue: number;
  cessNonAdvolValue: number;
  otherValue: number;
  totInvValue: number;
  transporterId: string;
  transporterName: string;
  transDocNo: string;
  transDocDate: string; // DD/MM/YYYY
  transMode: '1' | '2' | '3' | '4'; // 1: Road, 2: Rail, 3: Air, 4: Ship
  transDistance: string; // Distance in KM (as string per NIC spec)
  vehicleNo: string;
  vehicleType: 'R' | 'O'; // Regular / Over Dimensional Cargo
  itemList: EWayBillItemPayload[];
}

export interface EWayBillBulkJsonPayload {
  version: string; // e.g. "1.0.0421"
  billLists: EWayBillDocPayload[];
}

export interface TransportDetailsConfig {
  supplyType?: 'O' | 'I';
  transMode: '1' | '2' | '3' | '4';
  transporterId?: string;
  transporterName?: string;
  vehicleNo?: string;
  vehicleType?: 'R' | 'O';
  transDocNo?: string;
  transDocDate?: string;
  distanceKm?: number;
  fromPincode?: number | string;
  toPincode?: number | string;
  subSupplyType?: string;
  subSupplyDesc?: string;
  transactionType?: number;
  docType?: 'INV' | 'BIL' | 'BOE' | 'CHL' | 'OTH';
}

export interface EWayBillValidationIssue {
  invoiceId: string;
  invoiceNo: string;
  field: string;
  severity: 'error' | 'warning';
  message: string;
  messageHindi: string;
}

export interface SimulatedEWayBillResult {
  ewayBillNo: string;
  formattedEwbNo: string;
  ewayBillDate: string;
  validFrom: string;
  validUntil: string;
  generatedBy: string;
  portalNo: string;
  docType: string;
  docNo: string;
  docDate: string;
  transactionType: number;
  transactionTypeLabel: string;
  fromTrdName: string;
  fromGstin: string;
  fromAddr1: string;
  fromPlace: string;
  fromPincode: number;
  fromStateCode: number;
  fromStateName: string;
  toTrdName: string;
  toGstin: string;
  toAddr1: string;
  toPlace: string;
  toPincode: number;
  toStateCode: number;
  toStateName: string;
  taxableValue: number;
  cgstValue: number;
  sgstValue: number;
  igstValue: number;
  totInvValue: number;
  hsnCode: string;
  hsnDisplay: string;
  itemSummary: string;
  reasonForTransport: string;
  transMode: '1' | '2' | '3' | '4';
  transModeLabel: string;
  transporterId: string;
  transporterName: string;
  transDocNo: string;
  transDocDate: string;
  vehicleNo: string;
  vehicleType: 'R' | 'O';
  transDistance: string;
  enteredDate: string;
  enteredBy: string;
  cewbNo: string;
  multiVehInfo: string;
  status: 'ACTIVE' | 'CANCELLED';
  qrPayload: string;
}

export interface DistanceCalculationResult {
  distanceKm: number;
  method: 'PIN_TO_PIN' | 'CITY' | 'STATE' | 'LOCAL';
  fromLabel: string;
  toLabel: string;
}

// Standard Unit of Quantity Code (UQC) map for GST portal
const UQC_MAP: Record<string, string> = {
  pcs: 'PCS',
  pieces: 'PCS',
  piece: 'PCS',
  nos: 'NOS',
  number: 'NOS',
  numbers: 'NOS',
  box: 'BOX',
  boxes: 'BOX',
  kg: 'KGS',
  kgs: 'KGS',
  kilogram: 'KGS',
  mtr: 'MTR',
  meter: 'MTR',
  meters: 'MTR',
  set: 'SET',
  sets: 'SET',
  sqm: 'SQM',
  ltr: 'LTR',
  litre: 'LTR',
  litres: 'LTR',
  pac: 'PAC',
  pack: 'PAC',
  packs: 'PAC',
  packet: 'PAC',
  packets: 'PAC',
  rol: 'ROL',
  rolls: 'ROL',
  bag: 'BAG',
  bags: 'BAG',
  btl: 'BTL',
  bottle: 'BTL',
  bottles: 'BTL',
  can: 'CAN',
  tub: 'TUB',
  doz: 'DOZ',
  dozen: 'DOZ',
  oth: 'OTH',
};

const UQC_FULL_DESC: Record<string, string> = {
  PCS: 'PCS-PIECES',
  NOS: 'NOS-NUMBERS',
  BOX: 'BOX-BOX',
  KGS: 'KGS-KILOGRAMS',
  MTR: 'MTR-METERS',
  SET: 'SET-SETS',
  SQM: 'SQM-SQ. METERS',
  LTR: 'LTR-LITRES',
  PAC: 'PAC-PACKS',
  ROL: 'ROL-ROLLS',
  BAG: 'BAG-BAGS',
  BTL: 'BTL-BOTTLES',
  CAN: 'CAN-CANS',
  TUB: 'TUB-TUBES',
  DOZ: 'DOZ-DOZENS',
  OTH: 'OTH-OTHERS',
};

const SUB_SUPPLY_LABELS: Record<string, string> = {
  '1': 'Supply',
  '2': 'Import',
  '3': 'Export',
  '4': 'Job Work',
  '5': 'For Own Use',
  '7': 'Sales Return',
  '8': 'Others',
};

const TRANS_MODE_LABELS: Record<string, string> = {
  '1': 'Road',
  '2': 'Rail',
  '3': 'Air',
  '4': 'Ship',
};

const TRANSACTION_TYPE_LABELS: Record<number, string> = {
  1: 'Regular',
  2: 'Bill To - Ship To',
  3: 'Bill From - Dispatch From',
  4: 'Combination of 2 and 3',
};

export function getTransactionTypeLabel(txType?: number): string {
  return TRANSACTION_TYPE_LABELS[txType || 1] || 'Regular';
}

export function formatEwbNumberSpaced(ewbNo?: string): string {
  const digits = String(ewbNo || '').replace(/\D/g, '');
  if (!digits) return '—';
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ').trim();
}

// Offline latitude/longitude lookup for Indian 3-digit PIN prefixes (major hubs & districts)
const PIN3_COORDS: Record<string, [number, number, string]> = {
  '110': [28.6139, 77.2090, 'New Delhi'],
  '121': [28.4089, 77.3178, 'Faridabad'],
  '122': [28.4595, 77.0266, 'Gurugram'],
  '141': [30.9010, 75.8573, 'Ludhiana'],
  '143': [31.6340, 74.8723, 'Amritsar'],
  '144': [31.3260, 75.5762, 'Jalandhar'],
  '160': [30.7333, 76.7794, 'Chandigarh'],
  '171': [31.1048, 77.1734, 'Shimla'],
  '180': [32.7266, 74.8570, 'Jammu'],
  '190': [34.0837, 74.7973, 'Srinagar'],
  '201': [28.5355, 77.3910, 'Noida / Ghaziabad'],
  '202': [27.8974, 78.0880, 'Aligarh'],
  '208': [26.4499, 80.3319, 'Kanpur'],
  '211': [25.4358, 81.8463, 'Prayagraj'],
  '221': [25.3176, 82.9739, 'Varanasi'],
  '226': [26.8467, 80.9462, 'Lucknow'],
  '248': [30.3165, 78.0322, 'Dehradun'],
  '250': [28.9845, 77.7064, 'Meerut'],
  '282': [27.1767, 78.0081, 'Agra'],
  '302': [26.9124, 75.7873, 'Jaipur'],
  '305': [26.4499, 74.6399, 'Ajmer'],
  '313': [24.5854, 73.7125, 'Udaipur'],
  '324': [25.2138, 75.8648, 'Kota'],
  '342': [26.2389, 73.0243, 'Jodhpur'],
  '360': [22.3039, 70.8022, 'Rajkot'],
  '380': [23.0225, 72.5714, 'Ahmedabad'],
  '382': [23.2156, 72.6369, 'Gandhinagar'],
  '390': [22.3072, 73.1812, 'Vadodara'],
  '395': [21.1702, 72.8311, 'Surat'],
  '400': [19.0760, 72.8777, 'Mumbai'],
  '403': [15.4909, 73.8278, 'Panaji'],
  '410': [18.9894, 73.1175, 'Navi Mumbai / Raigad'],
  '411': [18.5204, 73.8567, 'Pune'],
  '416': [16.7050, 74.2433, 'Kolhapur'],
  '422': [19.9975, 73.7898, 'Nashik'],
  '431': [19.8762, 75.3433, 'Chhatrapati Sambhajinagar'],
  '440': [21.1458, 79.0882, 'Nagpur'],
  '450': [21.8245, 76.3520, 'Khandwa'],
  '452': [22.7196, 75.8577, 'Indore'],
  '455': [22.9676, 76.0534, 'Dewas'],
  '456': [23.1765, 75.7885, 'Ujjain'],
  '457': [23.3315, 75.0367, 'Ratlam'],
  '458': [24.4764, 74.8726, 'Neemuch'],
  '460': [22.7177, 77.7289, 'Betul'],
  '461': [22.7519, 77.7289, 'Hoshangabad / Narmadapuram'],
  '462': [23.2599, 77.4126, 'Bhopal'],
  '464': [23.5251, 77.8081, 'Vidisha / Raisen'],
  '465': [24.0002, 76.7224, 'Rajgarh'],
  '466': [23.2032, 77.0844, 'Sehore'],
  '470': [23.8388, 78.7378, 'Sagar'],
  '473': [24.6331, 77.3025, 'Guna'],
  '474': [26.2183, 78.1828, 'Gwalior'],
  '476': [26.4987, 77.9940, 'Morena'],
  '480': [22.0574, 78.9382, 'Chhindwara'],
  '482': [23.1815, 79.9864, 'Jabalpur'],
  '483': [23.8343, 80.3894, 'Katni'],
  '485': [24.6005, 80.8322, 'Satna'],
  '486': [24.5362, 81.3037, 'Rewa'],
  '490': [21.1938, 81.3509, 'Bhilai / Durg'],
  '492': [21.2514, 81.6296, 'Raipur'],
  '495': [22.0797, 82.1409, 'Bilaspur'],
  '500': [17.3850, 78.4867, 'Hyderabad'],
  '506': [17.9689, 79.5941, 'Warangal'],
  '520': [16.5062, 80.6480, 'Vijayawada'],
  '530': [17.6868, 83.2185, 'Visakhapatnam'],
  '560': [12.9716, 77.5946, 'Bengaluru'],
  '570': [12.2958, 76.6394, 'Mysuru'],
  '575': [12.9141, 74.8560, 'Mangaluru'],
  '580': [15.3647, 75.1240, 'Hubballi'],
  '600': [13.0827, 80.2707, 'Chennai'],
  '625': [9.9252, 78.1198, 'Madurai'],
  '641': [11.0168, 76.9558, 'Coimbatore'],
  '682': [9.9312, 76.2673, 'Kochi'],
  '695': [8.5241, 76.9366, 'Thiruvananthapuram'],
  '700': [22.5726, 88.3639, 'Kolkata'],
  '734': [26.7271, 88.3953, 'Siliguri'],
  '751': [20.2961, 85.8245, 'Bhubaneswar'],
  '753': [20.4625, 85.8830, 'Cuttack'],
  '781': [26.1445, 91.7362, 'Guwahati'],
  '800': [25.5941, 85.1376, 'Patna'],
  '834': [23.3441, 85.3096, 'Ranchi'],
  '831': [22.8046, 86.2029, 'Jamshedpur'],
};

// State capital coordinates (fallback when only GST state code is available)
const STATE_COORDS: Record<number, [number, number, string]> = {
  1: [32.7266, 74.8570, 'Jammu'],
  2: [31.1048, 77.1734, 'Shimla'],
  3: [30.9010, 75.8573, 'Ludhiana'],
  4: [30.7333, 76.7794, 'Chandigarh'],
  5: [30.3165, 78.0322, 'Dehradun'],
  6: [28.4595, 77.0266, 'Gurugram'],
  7: [28.6139, 77.2090, 'Delhi'],
  8: [26.9124, 75.7873, 'Jaipur'],
  9: [26.8467, 80.9462, 'Lucknow'],
  10: [25.5941, 85.1376, 'Patna'],
  11: [27.3389, 88.6065, 'Gangtok'],
  12: [27.0844, 93.6053, 'Itanagar'],
  13: [25.6751, 94.1086, 'Kohima'],
  14: [24.8170, 93.9368, 'Imphal'],
  15: [23.7271, 92.7176, 'Aizawl'],
  16: [23.8315, 91.2868, 'Agartala'],
  17: [25.5788, 91.8933, 'Shillong'],
  18: [26.1445, 91.7362, 'Guwahati'],
  19: [22.5726, 88.3639, 'Kolkata'],
  20: [23.3441, 85.3096, 'Ranchi'],
  21: [20.2961, 85.8245, 'Bhubaneswar'],
  22: [21.2514, 81.6296, 'Raipur'],
  23: [23.2599, 77.4126, 'Bhopal'],
  24: [23.0225, 72.5714, 'Ahmedabad'],
  26: [20.4283, 72.8397, 'Daman'],
  27: [19.0760, 72.8777, 'Mumbai'],
  29: [12.9716, 77.5946, 'Bengaluru'],
  30: [15.4909, 73.8278, 'Panaji'],
  31: [10.5667, 72.6417, 'Kavaratti'],
  32: [9.9312, 76.2673, 'Kochi'],
  33: [13.0827, 80.2707, 'Chennai'],
  34: [11.9416, 79.8083, 'Puducherry'],
  35: [11.6234, 92.7265, 'Sri Vijaya Puram'],
  36: [17.3850, 78.4867, 'Hyderabad'],
  37: [16.5062, 80.6480, 'Vijayawada'],
  38: [34.1526, 77.5771, 'Leh'],
};

const CITY_COORDS: Record<string, [number, number, string]> = Object.values(PIN3_COORDS).reduce(
  (acc, [lat, lon, label]) => {
    label.split('/').forEach((part) => {
      const key = part.trim().toLowerCase();
      if (key) acc[key] = [lat, lon, part.trim()];
    });
    return acc;
  },
  {} as Record<string, [number, number, string]>
);

// Extra city aliases
CITY_COORDS['bombay'] = CITY_COORDS['mumbai'];
CITY_COORDS['bangalore'] = CITY_COORDS['bengaluru'];
CITY_COORDS['gurgaon'] = CITY_COORDS['gurugram'];
CITY_COORDS['calcutta'] = CITY_COORDS['kolkata'];
CITY_COORDS['madras'] = CITY_COORDS['chennai'];
CITY_COORDS['aurangabad'] = CITY_COORDS['chhatrapati sambhajinagar'];
CITY_COORDS['allahabad'] = CITY_COORDS['prayagraj'];
CITY_COORDS['cochin'] = CITY_COORDS['kochi'];
CITY_COORDS['trivandrum'] = CITY_COORDS['thiruvananthapuram'];
CITY_COORDS['delhi'] = [28.6139, 77.2090, 'Delhi'];
CITY_COORDS['noida'] = [28.5355, 77.3910, 'Noida'];
CITY_COORDS['ghaziabad'] = [28.6692, 77.4538, 'Ghaziabad'];
CITY_COORDS['huzur'] = [23.2599, 77.4126, 'Bhopal'];
CITY_COORDS['misrod'] = [23.1686, 77.4584, 'Bhopal'];
CITY_COORDS['mandideep'] = [23.0913, 77.5150, 'Mandideep'];
CITY_COORDS['itarsi'] = [22.6140, 77.7623, 'Itarsi'];
CITY_COORDS['pithampur'] = [22.6013, 75.6966, 'Pithampur'];

const KNOWN_CITY_NAMES = Object.keys(CITY_COORDS).sort((a, b) => b.length - a.length);

function toFiniteNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function round2(value: unknown, fallback = 0): number {
  return Number(toFiniteNumber(value, fallback).toFixed(2));
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function normalizeUqc(unit?: string): string {
  if (!unit) return 'NOS';
  const clean = String(unit).trim().toLowerCase().split(/[\s-]+/)[0];
  return UQC_MAP[clean] || 'NOS';
}

export function formatGstUqcCode(unit?: string): string {
  const code = normalizeUqc(unit);
  return UQC_FULL_DESC[code] || `${code}-${code}`;
}

export function getStateNameFromCode(code?: number): string {
  if (!code || code <= 0) return '';
  return INDIAN_STATE_CODES[String(code).padStart(2, '0')] || '';
}

/**
 * Format any ISO or slash date to DD/MM/YYYY for NIC e-Way Bill portal
 */
export function formatToEwbDate(dateStr?: string): string {
  if (!dateStr) {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  }

  const clean = String(dateStr).trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(clean)) return clean;

  if (/^\d{4}-\d{2}-\d{2}/.test(clean)) {
    const [y, m, d] = clean.split('T')[0].split('-');
    return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
  }

  if (/^\d{2}-\d{2}-\d{4}$/.test(clean)) {
    const [d, m, y] = clean.split('-');
    return `${d}/${m}/${y}`;
  }

  const parsed = new Date(clean);
  if (!isNaN(parsed.getTime())) {
    return `${String(parsed.getDate()).padStart(2, '0')}/${String(parsed.getMonth() + 1).padStart(2, '0')}/${parsed.getFullYear()}`;
  }

  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

/**
 * Extract 6-digit Indian PIN code from any text or address string.
 * Returns 0 if not found (never returns a fake Delhi 110001 default).
 */
export function extractPincodeFromText(text?: string | number): number {
  if (text === undefined || text === null) return 0;
  const raw = String(text);
  const match = raw.match(/\b([1-8]\d{5})\b/);
  if (match) {
    return parseInt(match[1], 10);
  }
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 6 && /^[1-8]/.test(digits)) {
    return parseInt(digits, 10);
  }
  return 0;
}

/**
 * Parse 6-digit postal code / PIN code strictly from explicit value or address.
 * Returns 0 if missing (no hardcoded 110001).
 */
export function parsePincode(pinStr?: string | number, addressFallback?: string): number {
  const fromExplicit = extractPincodeFromText(pinStr);
  if (fromExplicit > 0) return fromExplicit;
  if (addressFallback) return extractPincodeFromText(addressFallback);
  return 0;
}

/**
 * Extract city name smartly from an Indian address string (e.g. "..., Bhopal - 462047, Madhya Pradesh" -> "Bhopal").
 * Never defaults to New Delhi.
 */
export function extractCityFromAddress(address?: string, stateFallback?: string): string {
  if (!address) return stateFallback ? String(stateFallback).replace(/^\d{2}\s*[-–]\s*/, '').trim() : '';
  const text = String(address).trim();
  if (!text) return stateFallback ? String(stateFallback).replace(/^\d{2}\s*[-–]\s*/, '').trim() : '';

  // 1. Check known Indian city dictionary first (highest precision)
  const lower = text.toLowerCase();
  for (const key of KNOWN_CITY_NAMES) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
      return CITY_COORDS[key][2];
    }
  }

  // 2. Pattern like "Bhopal - 462047" or "Bhopal, 462047"
  const pinCityMatch = text.match(/([A-Za-z][A-Za-z\s]{2,24}?)\s*[-–,]?\s*[1-8]\d{5}\b/);
  if (pinCityMatch) {
    const candidate = pinCityMatch[1].split(',').pop()?.trim() || '';
    if (candidate && candidate.length >= 3 && !/^\d+$/.test(candidate)) {
      return candidate;
    }
  }

  // 3. Fallback to comma-separated segment just before state name
  const stateNames = Object.values(INDIAN_STATE_CODES).map((s) => s.toLowerCase());
  const parts = text
    .split(',')
    .map((p) => p.replace(/\b[1-8]\d{5}\b/g, '').replace(/[-–]\s*$/, '').trim())
    .filter((p) => p.length >= 3 && !/^\d+$/.test(p) && p.toLowerCase() !== 'india');

  for (let i = parts.length - 1; i >= 0; i--) {
    const partLower = parts[i].toLowerCase();
    const isState = stateNames.some((st) => partLower === st || partLower.includes(st));
    if (!isState && !/\b(road|rd|street|marg|colony|nagar|sector|plot|shop|behind|school|floor|building|tower)\b/i.test(partLower)) {
      return parts[i].slice(0, 50);
    }
  }

  return stateFallback ? String(stateFallback).replace(/^\d{2}\s*[-–]\s*/, '').trim() : '';
}

/**
 * Parse GST State Code (2-digit integer, e.g., 23 for Madhya Pradesh, 27 for Maharashtra).
 * Returns 0 if not resolvable (no hardcoded 7 / Delhi default).
 */
export function parseStateCodeNum(codeOrName?: string, gstinFallback?: string): number {
  const tryParse = (val?: string): number => {
    if (!val) return 0;
    const clean = String(val).trim();
    if (!clean) return 0;

    // 1. Leading 2-digit state code
    const prefix = clean.substring(0, 2);
    if (/^\d{2}$/.test(prefix)) {
      const code = parseInt(prefix, 10);
      if (INDIAN_STATE_CODES[prefix] || (code >= 1 && code <= 38)) {
        return code;
      }
    }

    // 2. Match against official Indian state names
    const lower = clean.toLowerCase();
    for (const [code, name] of Object.entries(INDIAN_STATE_CODES)) {
      const nLower = name.toLowerCase();
      if (lower === nLower || lower.includes(nLower) || nLower.includes(lower)) {
        return parseInt(code, 10);
      }
    }
    return 0;
  };

  return tryParse(codeOrName) || tryParse(gstinFallback) || 0;
}

/**
 * Parse numeric HSN code (at least 2, 4, 6 or 8 digits)
 */
export function parseHsnCode(hsnStr?: string | number): number {
  if (!hsnStr) return 0;
  const digits = String(hsnStr).replace(/\D/g, '');
  if (digits.length >= 2) {
    return parseInt(digits, 10);
  }
  return 0;
}

/**
 * Resolve offline coordinates from PIN -> City -> State code
 */
function resolveCoords(params: {
  pincode?: number | string;
  city?: string;
  stateCode?: number;
}): { coords: [number, number]; label: string; kind: 'PIN_TO_PIN' | 'CITY' | 'STATE' } | null {
  const pin = extractPincodeFromText(params.pincode);
  if (pin > 0) {
    const p3 = String(pin).slice(0, 3);
    if (PIN3_COORDS[p3]) {
      const [lat, lon, name] = PIN3_COORDS[p3];
      return { coords: [lat, lon], label: `${name} (${pin})`, kind: 'PIN_TO_PIN' };
    }
  }

  if (params.city) {
    const cLower = params.city.trim().toLowerCase();
    for (const key of KNOWN_CITY_NAMES) {
      if (cLower === key || cLower.includes(key)) {
        const [lat, lon, name] = CITY_COORDS[key];
        return { coords: [lat, lon], label: pin > 0 ? `${name} (${pin})` : name, kind: 'CITY' };
      }
    }
  }

  if (params.stateCode && STATE_COORDS[params.stateCode]) {
    const [lat, lon, name] = STATE_COORDS[params.stateCode];
    return {
      coords: [lat, lon],
      label: pin > 0 ? `${name} (${pin})` : getStateNameFromCode(params.stateCode) || name,
      kind: 'STATE',
    };
  }

  return null;
}

/**
 * Offline PIN-to-PIN / City road-distance calculator using Haversine formula × 1.28 road factor.
 */
export function calculatePinToPinDistance(params: {
  fromPincode?: number | string;
  toPincode?: number | string;
  fromCity?: string;
  toCity?: string;
  fromStateCode?: number;
  toStateCode?: number;
}): DistanceCalculationResult {
  const fromPin = extractPincodeFromText(params.fromPincode);
  const toPin = extractPincodeFromText(params.toPincode);

  const fromRes = resolveCoords({
    pincode: fromPin,
    city: params.fromCity,
    stateCode: params.fromStateCode,
  });
  const toRes = resolveCoords({
    pincode: toPin,
    city: params.toCity,
    stateCode: params.toStateCode,
  });

  const fromLabel =
    fromRes?.label ||
    [params.fromCity, fromPin > 0 ? String(fromPin) : ''].filter(Boolean).join(' ') ||
    getStateNameFromCode(params.fromStateCode) ||
    'Origin';
  const toLabel =
    toRes?.label ||
    [params.toCity, toPin > 0 ? String(toPin) : ''].filter(Boolean).join(' ') ||
    getStateNameFromCode(params.toStateCode) ||
    'Destination';

  // Exact same 6-digit PIN
  if (fromPin > 0 && toPin > 0 && fromPin === toPin) {
    return { distanceKm: 15, method: 'LOCAL', fromLabel, toLabel };
  }

  // Same 3-digit PIN zone (e.g., 462047 -> 462011 inside Bhopal)
  if (fromPin > 0 && toPin > 0 && String(fromPin).slice(0, 3) === String(toPin).slice(0, 3)) {
    const pinDiff = Math.abs(fromPin - toPin);
    const localKm = Math.max(10, Math.min(45, Math.round(12 + pinDiff * 0.45)));
    return { distanceKm: localKm, method: 'PIN_TO_PIN', fromLabel, toLabel };
  }

  if (fromRes && toRes) {
    const airKm = haversineKm(fromRes.coords[0], fromRes.coords[1], toRes.coords[0], toRes.coords[1]);
    if (airKm < 5) {
      return { distanceKm: 20, method: 'LOCAL', fromLabel, toLabel };
    }
    const roadKm = Math.max(20, Math.min(4000, Math.round(airKm * 1.28)));
    const method =
      fromRes.kind === 'PIN_TO_PIN' && toRes.kind === 'PIN_TO_PIN'
        ? 'PIN_TO_PIN'
        : fromRes.kind === 'CITY' || toRes.kind === 'CITY'
        ? 'CITY'
        : 'STATE';
    return { distanceKm: roadKm, method, fromLabel, toLabel };
  }

  return {
    distanceKm: estimateTransportDistance(params.fromStateCode || 0, params.toStateCode || 0),
    method: 'STATE',
    fromLabel,
    toLabel,
  };
}

/**
 * Fallback road distance estimate between consignor & consignee states
 */
export function estimateTransportDistance(fromStateCode: number, toStateCode: number): number {
  if (fromStateCode > 0 && toStateCode > 0 && STATE_COORDS[fromStateCode] && STATE_COORDS[toStateCode]) {
    if (fromStateCode === toStateCode) return 65;
    const [lat1, lon1] = STATE_COORDS[fromStateCode];
    const [lat2, lon2] = STATE_COORDS[toStateCode];
    return Math.max(65, Math.min(4000, Math.round(haversineKm(lat1, lon1, lat2, lon2) * 1.28)));
  }
  if (fromStateCode === toStateCode) return 65;
  const diff = Math.abs(fromStateCode - toStateCode);
  if (diff <= 2) return 220;
  if (diff <= 6) return 450;
  if (diff <= 15) return 850;
  if (diff <= 25) return 1400;
  return 1850;
}

/**
 * Resolve dynamic supplier & buyer location metadata from real Company & Invoice records.
 */
export function resolveInvoiceLocations(
  invoice: SalesInvoice | undefined,
  company: CompanyDetails,
  overrides?: { fromPincode?: number | string; toPincode?: number | string }
) {
  const userGstin = company.gstin ? String(company.gstin).trim().toUpperCase() : '';
  const fromStateCode = parseStateCodeNum(company.stateCode || company.state, userGstin);
  const fromStateName = getStateNameFromCode(fromStateCode) || company.state || '';
  const fromPinOverride = extractPincodeFromText(overrides?.fromPincode);
  const fromPincode = fromPinOverride > 0 ? fromPinOverride : parsePincode(company.pincode, company.address);
  const fromPlace = company.city?.trim() || extractCityFromAddress(company.address, fromStateName);

  const rawPartyGstin = invoice?.partyGstin ? String(invoice.partyGstin).trim().toUpperCase() : '';
  const toStateCode =
    parseStateCodeNum(rawPartyGstin.length >= 2 ? rawPartyGstin.slice(0, 2) : '', '') ||
    parseStateCodeNum(invoice?.placeOfSupply || '', '') ||
    parseStateCodeNum(invoice?.partyState || '', '') ||
    fromStateCode;
  const toStateName = getStateNameFromCode(toStateCode) || invoice?.partyState || invoice?.placeOfSupply || '';
  const buyerAddr = invoice?.shippingAddress || invoice?.partyAddress || '';
  const toPinOverride = extractPincodeFromText(overrides?.toPincode);
  const toPincode = toPinOverride > 0 ? toPinOverride : parsePincode(invoice?.partyPincode, `${buyerAddr} ${invoice?.placeOfSupply || ''}`);
  const toPlace =
    invoice?.partyCity?.trim() || extractCityFromAddress(buyerAddr, toStateName);

  const distInfo = calculatePinToPinDistance({
    fromPincode,
    toPincode,
    fromCity: fromPlace,
    toCity: toPlace,
    fromStateCode,
    toStateCode,
  });

  return {
    userGstin,
    fromStateCode,
    fromStateName,
    fromPincode,
    fromPlace,
    toStateCode,
    toStateName,
    toPincode,
    toPlace,
    distInfo,
  };
}

/**
 * Build Single e-Way Bill Document object per NIC JSON specifications (100% real Company & Invoice data)
 */
export function convertInvoiceToEWayBill(
  invoice: SalesInvoice,
  company: CompanyDetails,
  config?: Partial<TransportDetailsConfig>
): EWayBillDocPayload {
  const loc = resolveInvoiceLocations(invoice, company, {
    fromPincode: config?.fromPincode,
    toPincode: config?.toPincode,
  });
  const { userGstin, fromStateCode, fromPincode, fromPlace, toStateCode, toPincode, toPlace, distInfo } = loc;

  // Distance: manual override if > 0, else auto-computed PIN-to-PIN distance
  const manualDist = toFiniteNumber(config?.distanceKm, 0);
  const finalDistance = manualDist > 0 ? Math.min(4000, Math.round(manualDist)) : distInfo.distanceKm;

  // Clean vehicle registration number (no dashes/spaces per NIC; empty string if not provided)
  const rawVeh = String(config?.vehicleNo || invoice.shippedVia || '');
  const cleanVehicleNo = rawVeh.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();

  const docType = config?.docType || (invoice.invoiceType === 'RETAIL_BILL' ? 'BIL' : 'INV');

  const safeInvoiceNo = String(invoice.invoiceNumber || 'INV-001');
  const subtotal = toFiniteNumber(invoice.subtotal, 0);
  const totalDiscount = toFiniteNumber(invoice.totalDiscount, 0);
  const fallbackTaxable = round2(subtotal - totalDiscount);

  // Items List
  const rawItems = Array.isArray(invoice.items) ? invoice.items : [];
  const items: EWayBillItemPayload[] =
    rawItems.length > 0
      ? rawItems.map((item, idx) => {
          const compat = item as unknown as Record<string, unknown>;
          const quantity = toFiniteNumber(item?.quantity ?? compat?.qty, 0);
          const rate = toFiniteNumber(item?.rate, 0);
          const discountPercent = toFiniteNumber(item?.discountPercent, 0);
          const computedTaxable = quantity * rate * (1 - discountPercent / 100);
          const rawTaxable = compat?.taxableValue ?? compat?.taxableAmount;
          const taxable =
            rawTaxable !== undefined && rawTaxable !== null && rawTaxable !== ''
              ? toFiniteNumber(rawTaxable, computedTaxable)
              : computedTaxable;
          const rawTaxRate = item?.taxRate ?? compat?.gstRate;
          const taxRate =
            rawTaxRate !== undefined && rawTaxRate !== null && rawTaxRate !== ''
              ? toFiniteNumber(rawTaxRate, 18)
              : 18;
          const isInterState = Boolean(invoice.isInterState || (fromStateCode > 0 && toStateCode > 0 && fromStateCode !== toStateCode));
          const cgstRateVal = isInterState
            ? 0
            : round2(
                compat?.cgstRate !== undefined && compat?.cgstRate !== null && compat?.cgstRate !== ''
                  ? compat.cgstRate
                  : taxRate / 2
              );
          const sgstRateVal = isInterState
            ? 0
            : round2(
                compat?.sgstRate !== undefined && compat?.sgstRate !== null && compat?.sgstRate !== ''
                  ? compat.sgstRate
                  : taxRate / 2
              );
          const igstRateVal = isInterState
            ? round2(
                compat?.igstRate !== undefined && compat?.igstRate !== null && compat?.igstRate !== ''
                  ? compat.igstRate
                  : taxRate
              )
            : 0;
          const cessRateVal = round2(compat?.cessRate, 0);

          return {
            itemNo: idx + 1,
            productName: item?.itemName ? String(item.itemName).trim() : `Item ${idx + 1}`,
            productDesc: item?.itemName ? String(item.itemName) : 'Goods',
            hsnCode: parseHsnCode(item?.hsnSacCode),
            quantity: round2(quantity),
            qtyUnit: normalizeUqc(item?.unit),
            cgstRate: cgstRateVal,
            sgstRate: sgstRateVal,
            igstRate: igstRateVal,
            cessRate: cessRateVal,
            cessNonAdvol: 0,
            taxableAmount: round2(taxable),
          };
        })
      : [
          {
            itemNo: 1,
            productName: 'Goods / Services',
            productDesc: 'Commercial consignment',
            hsnCode: 0,
            quantity: 1,
            qtyUnit: 'NOS',
            cgstRate: invoice.isInterState ? 0 : 9,
            sgstRate: invoice.isInterState ? 0 : 9,
            igstRate: invoice.isInterState ? 18 : 0,
            cessRate: 0,
            cessNonAdvol: 0,
            taxableAmount: fallbackTaxable,
          },
        ];

  const totalTaxable = fallbackTaxable;
  const cgst = round2(invoice.cgstAmount, 0);
  const sgst = round2(invoice.sgstAmount, 0);
  const igst = round2(invoice.igstAmount, 0);
  const roundOff = round2(invoice.roundOff, 0);

  const rawPartyGstin = invoice.partyGstin ? String(invoice.partyGstin).trim() : '';
  const cleanPartyGstin = rawPartyGstin.length === 15 ? rawPartyGstin.toUpperCase() : 'URP';

  return {
    userGstin,
    supplyType: config?.supplyType || 'O',
    subSupplyType: config?.subSupplyType || '1',
    subSupplyDesc: config?.subSupplyDesc || '',
    docType,
    docNo: safeInvoiceNo.replace(/[^a-zA-Z0-9\/\-]/g, '').substring(0, 16),
    docDate: formatToEwbDate(invoice.date),
    fromGstin: userGstin,
    fromTrdName: company.name ? String(company.name).trim().substring(0, 100) : '',
    fromAddr1: company.address ? String(company.address).trim().substring(0, 100) : '',
    fromAddr2: '',
    fromPlace,
    fromPincode,
    actFromStateCode: fromStateCode,
    fromStateCode: fromStateCode,
    toGstin: cleanPartyGstin,
    toTrdName: invoice.partyName ? String(invoice.partyName).trim().substring(0, 100) : '',
    toAddr1: invoice.partyAddress ? String(invoice.partyAddress).trim().substring(0, 100) : '',
    toAddr2: '',
    toPlace,
    toPincode,
    actToStateCode: toStateCode,
    toStateCode: toStateCode,
    transactionType: config?.transactionType || (invoice.shippingAddress ? 2 : 1),
    dispatchFromGSTIN: '',
    dispatchFromTradeName: '',
    shipToGSTIN: invoice.shippingGstin || '',
    shipToTradeName: invoice.shippingName || '',
    totalValue: totalTaxable,
    cgstValue: cgst,
    sgstValue: sgst,
    igstValue: igst,
    cessValue: 0,
    cessNonAdvolValue: 0,
    otherValue: roundOff,
    totInvValue: round2(invoice.grandTotal, totalTaxable + cgst + sgst + igst + roundOff),
    transporterId: config?.transporterId ? String(config.transporterId).trim().toUpperCase() : '',
    transporterName: config?.transporterName ? String(config.transporterName).trim() : '',
    transDocNo: config?.transDocNo ? String(config.transDocNo).trim() : String(invoice.deliveryNoteNo || '').trim(),
    transDocDate: formatToEwbDate(config?.transDocDate || invoice.deliveryNoteDate || invoice.date),
    transMode: config?.transMode || '1',
    transDistance: String(finalDistance),
    vehicleNo: cleanVehicleNo,
    vehicleType: config?.vehicleType || 'R',
    itemList: items,
  };
}

/**
 * Generate Complete NIC Bulk e-Way Bill JSON Payload
 */
export function generateBulkEWayBillJson(
  invoices: SalesInvoice[],
  company: CompanyDetails,
  configPerInvoice?: Record<string, Partial<TransportDetailsConfig>>
): EWayBillBulkJsonPayload {
  const billLists = invoices.map((inv) => {
    const cfg = configPerInvoice ? configPerInvoice[inv.id] : undefined;
    return convertInvoiceToEWayBill(inv, company, cfg);
  });

  return {
    version: '1.0.0421',
    billLists,
  };
}

/**
 * Validate Selected Invoices against official NIC e-Way Bill requirements
 */
export function validateInvoicesForEWayBill(
  invoices: SalesInvoice[],
  company: CompanyDetails,
  configPerInvoice?: Record<string, Partial<TransportDetailsConfig>>
): EWayBillValidationIssue[] {
  const issues: EWayBillValidationIssue[] = [];

  if (!company.gstin || String(company.gstin).trim().length !== 15) {
    issues.push({
      invoiceId: 'company',
      invoiceNo: 'COMPANY',
      field: 'company.gstin',
      severity: 'error',
      message: 'Company GSTIN is missing or not a valid 15-character identifier.',
      messageHindi: 'कंपनी का 15-अंकों का वैध GSTIN नंबर दर्ज नहीं है।',
    });
  }

  const companyPin = parsePincode(company.pincode, company.address);
  if (!companyPin) {
    issues.push({
      invoiceId: 'company',
      invoiceNo: 'COMPANY',
      field: 'company.pincode',
      severity: 'warning',
      message: 'Supplier 6-digit PIN code not found in Company Settings/Address. Add it for exact NIC dispatch validation.',
      messageHindi: 'कंपनी पते/सेटिंग्स में 6-अंकों का PIN कोड नहीं मिला। सटीक दूरी के लिए जोड़ें।',
    });
  }

  invoices.forEach((inv) => {
    const cfg = configPerInvoice ? configPerInvoice[inv.id] : undefined;
    const veh = String(cfg?.vehicleNo || inv.shippedVia || '').replace(/[^a-zA-Z0-9]/g, '');
    const transId = String(cfg?.transporterId || '').trim();
    const loc = resolveInvoiceLocations(inv, company);

    if (toFiniteNumber(inv.grandTotal, 0) > 50000) {
      if (!veh && !transId) {
        issues.push({
          invoiceId: inv.id,
          invoiceNo: inv.invoiceNumber,
          field: 'transport',
          severity: 'error',
          message: `Mandatory e-Way Bill for invoice above ₹50,000 (${inv.invoiceNumber}). Either Vehicle Number or Transporter ID is required in Part-B.`,
          messageHindi: `₹50,000 से अधिक के इनवॉइस (${inv.invoiceNumber}) के लिए e-Way Bill अनिवार्य है। पार्ट-बी में वाहन संख्या या ट्रांसपोर्टर आईडी आवश्यक है।`,
        });
      }
    } else if (!veh && !transId) {
      issues.push({
        invoiceId: inv.id,
        invoiceNo: inv.invoiceNumber,
        field: 'transport',
        severity: 'warning',
        message: `Consignment is below ₹50,000 (${inv.invoiceNumber}). Vehicle No. or Transporter ID recommended for generating Part-B.`,
        messageHindi: `चालान राशि ₹50,000 से कम है (${inv.invoiceNumber})। पूर्ण ई-वे बिल हेतु वाहन नंबर प्रदान करना अनुशंसित है।`,
      });
    }

    if (!inv.partyName || String(inv.partyName).trim().length < 3) {
      issues.push({
        invoiceId: inv.id,
        invoiceNo: inv.invoiceNumber,
        field: 'partyName',
        severity: 'error',
        message: `Recipient / Customer name is missing for invoice ${inv.invoiceNumber}.`,
        messageHindi: `इनवॉइस ${inv.invoiceNumber} में प्राप्तकर्ता/ग्राहक का नाम अनुपस्थित है।`,
      });
    }

    const cleanGstin = inv.partyGstin ? String(inv.partyGstin).trim() : '';
    if (cleanGstin && cleanGstin.toUpperCase() !== 'URP' && cleanGstin.length !== 15) {
      issues.push({
        invoiceId: inv.id,
        invoiceNo: inv.invoiceNumber,
        field: 'partyGstin',
        severity: 'warning',
        message: `Customer GSTIN is ${cleanGstin.length} chars (expected 15). Set as 'URP' if unregistered.`,
        messageHindi: `ग्राहक का GSTIN अमान्य है। यदि ग्राहक पंजीकृत नहीं है तो 'URP' होना चाहिए।`,
      });
    }

    if (!loc.toPincode) {
      issues.push({
        invoiceId: inv.id,
        invoiceNo: inv.invoiceNumber,
        field: 'toPincode',
        severity: 'warning',
        message: `Buyer 6-digit PIN code missing on ${inv.invoiceNumber}. Distance estimated using city/state coordinates.`,
        messageHindi: `इनवॉइस ${inv.invoiceNumber} में ग्राहक का 6-अंकों का PIN कोड नहीं है। शहर/राज्य से दूरी अनुमानित की गई है।`,
      });
    }

    const invItems = Array.isArray(inv.items) ? inv.items : [];
    if (invItems.length === 0) {
      issues.push({
        invoiceId: inv.id,
        invoiceNo: inv.invoiceNumber,
        field: 'items',
        severity: 'error',
        message: `No line items found in invoice ${inv.invoiceNumber}. At least 1 item is required.`,
        messageHindi: `इनवॉइस ${inv.invoiceNumber} में कोई आइटम नहीं मिला। कम से कम एक आइटम आवश्यक है।`,
      });
    } else {
      invItems.forEach((item, itemIdx) => {
        const hsnText = item?.hsnSacCode !== undefined && item?.hsnSacCode !== null ? String(item.hsnSacCode).trim() : '';
        if (!hsnText || hsnText.length < 2) {
          issues.push({
            invoiceId: inv.id,
            invoiceNo: inv.invoiceNumber,
            field: `item[${itemIdx}].hsn`,
            severity: 'warning',
            message: `HSN code missing or short for item "${item?.itemName || `Item ${itemIdx + 1}`}" in ${inv.invoiceNumber}.`,
            messageHindi: `इनवॉइस ${inv.invoiceNumber} में आइटम "${item?.itemName || `Item ${itemIdx + 1}`}" का HSN कोड नहीं मिला।`,
          });
        }
      });
    }

    const dist = toFiniteNumber(cfg?.distanceKm, 0);
    if (dist > 4000) {
      issues.push({
        invoiceId: inv.id,
        invoiceNo: inv.invoiceNumber,
        field: 'distance',
        severity: 'error',
        message: `Transit distance (${dist} km) exceeds NIC portal maximum limit of 4000 km.`,
        messageHindi: `परिवहन दूरी (${dist} km) पोर्टल की अधिकतम सीमा 4000 किमी से अधिक है।`,
      });
    }
  });

  return issues;
}

/**
 * Simulate authentic NIC e-Way Bill response & populate full Form GST EWB-01 Print Slip fields
 */
export function simulateEWayBillGeneration(doc: EWayBillDocPayload): SimulatedEWayBillResult {
  const now = new Date();

  const yr = String(now.getFullYear()).slice(-2);
  const mo = String(now.getMonth() + 1).padStart(2, '0');
  const randSeq = Math.floor(10000000 + Math.random() * 90000000);
  const ewayBillNo = `${yr}${mo}${randSeq}`;

  const dist = parseInt(doc.transDistance, 10) || 100;
  const daysAllowed =
    doc.vehicleType === 'O' ? Math.max(1, Math.ceil(dist / 20)) : Math.max(1, Math.ceil(dist / 200));

  const validUntilDate = new Date(now.getTime() + daysAllowed * 24 * 60 * 60 * 1000);
  const timeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
  const enteredDate = `${formatToEwbDate(now.toISOString())} ${timeStr}`;

  const primaryItem = doc.itemList?.[0];
  const hsnCodes = Array.from(
    new Set((doc.itemList || []).map((i) => (i.hsnCode > 0 ? String(i.hsnCode) : '')).filter(Boolean))
  );
  const hsnCode = hsnCodes.length > 0 ? hsnCodes.join(', ') : '—';
  const primaryHsn = primaryItem?.hsnCode && primaryItem.hsnCode > 0 ? String(primaryItem.hsnCode) : '—';
  const extraItemsCount = Math.max(0, (doc.itemList?.length || 1) - 1);
  const hsnDisplay = primaryItem
    ? `${primaryHsn} - ${primaryItem.productName}${extraItemsCount > 0 ? ` (+${extraItemsCount})` : ''}`
    : primaryHsn;
  const itemSummary = primaryItem
    ? `${primaryItem.productName}${extraItemsCount > 0 ? ` (+${extraItemsCount} more)` : ''}`
    : 'Goods';

  const fromStateName = getStateNameFromCode(doc.actFromStateCode || doc.fromStateCode);
  const toStateName = getStateNameFromCode(doc.actToStateCode || doc.toStateCode);
  const reasonLabel = `${doc.supplyType === 'O' ? 'Outward' : 'Inward'} - ${
    SUB_SUPPLY_LABELS[doc.subSupplyType] || 'Supply'
  }`;
  const formattedEwbNo = formatEwbNumberSpaced(ewayBillNo);
  const transactionType = doc.transactionType || 1;
  const transactionTypeLabel = getTransactionTypeLabel(transactionType);

  const qrPayload = JSON.stringify({
    ewbNo: ewayBillNo,
    ewbDt: enteredDate,
    genGstin: doc.fromGstin || 'NA',
    docNo: doc.docNo,
    docDt: doc.docDate,
    totVal: doc.totInvValue,
    toGstin: doc.toGstin,
    vehNo: doc.vehicleNo || '',
    hsn: primaryHsn,
  });

  return {
    ewayBillNo,
    formattedEwbNo,
    ewayBillDate: enteredDate,
    validFrom: `${enteredDate} [${dist} Kms]`,
    validUntil: `${formatToEwbDate(validUntilDate.toISOString())} 11:59:00 PM`,
    generatedBy: doc.fromGstin ? `${doc.fromGstin} - ${doc.fromTrdName}` : doc.fromTrdName,
    portalNo: '1',
    docType: doc.docType,
    docNo: doc.docNo,
    docDate: doc.docDate,
    transactionType,
    transactionTypeLabel,
    fromTrdName: doc.fromTrdName,
    fromGstin: doc.fromGstin,
    fromAddr1: doc.fromAddr1,
    fromPlace: doc.fromPlace,
    fromPincode: doc.fromPincode,
    fromStateCode: doc.actFromStateCode || doc.fromStateCode,
    fromStateName,
    toTrdName: doc.toTrdName,
    toGstin: doc.toGstin,
    toAddr1: doc.toAddr1,
    toPlace: doc.toPlace,
    toPincode: doc.toPincode,
    toStateCode: doc.actToStateCode || doc.toStateCode,
    toStateName,
    taxableValue: doc.totalValue,
    cgstValue: doc.cgstValue,
    sgstValue: doc.sgstValue,
    igstValue: doc.igstValue,
    totInvValue: doc.totInvValue,
    hsnCode,
    hsnDisplay,
    itemSummary,
    reasonForTransport: reasonLabel,
    transMode: doc.transMode,
    transModeLabel: TRANS_MODE_LABELS[doc.transMode] || 'Road',
    transporterId: doc.transporterId,
    transporterName: doc.transporterName,
    transDocNo: doc.transDocNo,
    transDocDate: doc.transDocDate,
    vehicleNo: doc.vehicleNo,
    vehicleType: doc.vehicleType,
    transDistance: `${doc.transDistance} KM`,
    enteredDate,
    enteredBy: doc.fromGstin || doc.fromTrdName,
    cewbNo: '-',
    multiVehInfo: '-',
    status: 'ACTIVE',
    qrPayload,
  };
}

/**
 * Trigger download of formatted JSON file
 */
export function downloadEWayBillJsonFile(
  payload: EWayBillBulkJsonPayload,
  customFilename?: string
): void {
  const jsonContent = JSON.stringify(payload, null, 2);
  const dateStr = new Date().toISOString().split('T')[0];
  const count = payload.billLists.length;
  const filename = customFilename || `NIC_eWayBill_Bulk_${count}_Invoices_${dateStr}.json`;

  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
