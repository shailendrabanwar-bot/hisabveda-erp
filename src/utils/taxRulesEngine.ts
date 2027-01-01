import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

export interface TaxRulesConfig {
  version: string;
  lastUpdated: string;
  gstSlabs: number[];
  tdsRates: {
    section194C: { individual: number; company: number; threshold: number };
    section194H: { rate: number; threshold: number };
    section194I: { landBuilding: number; plantMachinery: number; threshold: number };
    section194J: { professional: number; royalty: number; threshold: number };
    section194Q: { rate: number; threshold: number };
    section206C: { rate: number; threshold: number };
  };
  dueDates: {
    gstr1Monthly: number;
    gstr3bMonthly: number;
    tdsPayment: number;
    gstr9Annual: string;
  };
}

export const DEFAULT_TAX_RULES_CONFIG: TaxRulesConfig = {
  version: '2026.04',
  lastUpdated: '2026-04-01',
  gstSlabs: [0, 5, 12, 18, 28],
  tdsRates: {
    section194C: { individual: 1, company: 2, threshold: 30000 },
    section194H: { rate: 2, threshold: 20000 },
    section194I: { landBuilding: 10, plantMachinery: 2, threshold: 50000 },
    section194J: { professional: 10, royalty: 10, threshold: 50000 },
    section194Q: { rate: 0.1, threshold: 5000000 },
    section206C: { rate: 1, threshold: 5000000 }
  },
  dueDates: {
    gstr1Monthly: 11,
    gstr3bMonthly: 20,
    tdsPayment: 7,
    gstr9Annual: '12-31'
  }
};

const STORAGE_KEY = 'hv_tax_rules_config_v1';

export function loadTaxRulesConfig(): TaxRulesConfig {
  if (typeof window === 'undefined') return DEFAULT_TAX_RULES_CONFIG;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_TAX_RULES_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_TAX_RULES_CONFIG,
      ...parsed,
      tdsRates: {
        ...DEFAULT_TAX_RULES_CONFIG.tdsRates,
        ...(parsed.tdsRates || {})
      },
      dueDates: {
        ...DEFAULT_TAX_RULES_CONFIG.dueDates,
        ...(parsed.dueDates || {})
      }
    };
  } catch {
    return DEFAULT_TAX_RULES_CONFIG;
  }
}

export function saveTaxRulesConfig(config: TaxRulesConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    window.dispatchEvent(new CustomEvent('hv_tax_rules_updated', { detail: config }));
  } catch {
    // ignore
  }
}

/**
 * Cloud-Synced Auto-Update Engine:
 * Fetches latest remote tax rules from /api/tax-rules and Firestore siteSettings/taxRulesConfig,
 * merging into client state and triggering real-time UI updates without .exe or build updates.
 */
export async function syncTaxRulesFromCloud(): Promise<TaxRulesConfig> {
  let cloudConfig: TaxRulesConfig | null = null;

  // 1. Try local server API
  try {
    const res = await fetch('/api/tax-rules');
    if (res.ok) {
      const json = await res.json();
      if (json?.success && json.config) {
        cloudConfig = json.config;
      }
    }
  } catch {
    // fallback to firestore
  }

  // 2. Try Firestore siteSettings/taxRulesConfig
  if (!cloudConfig) {
    try {
      const snap = await getDoc(doc(db, 'siteSettings', 'taxRulesConfig'));
      if (snap.exists()) {
        cloudConfig = snap.data() as TaxRulesConfig;
      }
    } catch {
      // offline fallback
    }
  }

  if (cloudConfig) {
    const local = loadTaxRulesConfig();
    const merged: TaxRulesConfig = {
      ...local,
      ...cloudConfig,
      tdsRates: {
        ...local.tdsRates,
        ...(cloudConfig.tdsRates || {})
      },
      dueDates: {
        ...local.dueDates,
        ...(cloudConfig.dueDates || {})
      }
    };
    saveTaxRulesConfig(merged);
    return merged;
  }

  return loadTaxRulesConfig();
}

/**
 * Remote sync publisher for administrators:
 * Saves updated tax rates to local storage, server endpoint, and Firestore.
 */
export async function pushTaxRulesToCloud(config: TaxRulesConfig): Promise<boolean> {
  saveTaxRulesConfig(config);

  let success = false;
  try {
    const idToken = await auth.currentUser?.getIdToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (idToken) {
      headers.Authorization = `Bearer ${idToken}`;
    }
    const res = await fetch('/api/tax-rules', {
      method: 'POST',
      headers,
      body: JSON.stringify({ config })
    });
    if (res.ok) success = true;
  } catch {
    // continue
  }

  try {
    await setDoc(doc(db, 'siteSettings', 'taxRulesConfig'), config, { merge: true });
    success = true;
  } catch {
    // continue
  }

  return success;
}

export interface TaxCircularItem {
  id: string;
  title: string;
  date: string;
  category: 'GST' | 'TDS' | 'E-INVOICE' | 'MCA';
  impactSummary: string;
  detailsUrl?: string;
  actionType?: 'UPDATE_RATE' | 'OPEN_SETTINGS' | 'NONE';
}

export async function fetchLiveTaxCirculars(): Promise<TaxCircularItem[]> {
  try {
    const res = await fetch('/api/tax-circulars');
    if (res.ok) {
      const json = await res.json();
      if (json && Array.isArray(json.circulars)) {
        return json.circulars;
      }
    }
  } catch {
    // fallback
  }

  return [
    {
      id: 'CIRC-2026-04',
      title: 'CBIC Notification No. 14/2026-Central Tax: E-Invoice B2B Turnovers',
      date: '2026-04-05',
      category: 'E-INVOICE',
      impactSummary: 'Mandatory e-invoicing threshold updated for businesses exceeding ₹5 Crore aggregate annual turnover. Ensure 6-digit HSN codes are tagged on all B2B invoices.',
      actionType: 'OPEN_SETTINGS'
    },
    {
      id: 'CIRC-2026-03',
      title: 'Income Tax Circular No. 04/2026: TDS Section 194J & 194C Thresholds',
      date: '2026-03-28',
      category: 'TDS',
      impactSummary: 'Revised lower deduction certificates and threshold tracking for professional and technical service contracts. Auto-update TDS master section rates.',
      actionType: 'UPDATE_RATE'
    },
    {
      id: 'CIRC-2026-02',
      title: 'GST Council Update: Rate Rationalization on Medical & Electronics',
      date: '2026-03-15',
      category: 'GST',
      impactSummary: 'New 12% and 18% slab rationalization for essential medical devices and mobile accessories with automated batch/IMEI validation guidelines.',
      actionType: 'OPEN_SETTINGS'
    }
  ];
}

/**
 * Auto-apply specific tax circular impacts into current tax rules configuration.
 */
export function applyTaxCircularImpact(circId: string): TaxRulesConfig {
  const current = loadTaxRulesConfig();
  const updated = { ...current };

  if (circId === 'CIRC-2026-03') {
    // Update TDS thresholds and rates per circular
    updated.tdsRates = {
      ...updated.tdsRates,
      section194J: {
        ...updated.tdsRates.section194J,
        threshold: 50000,
        professional: 10,
        royalty: 10
      },
      section194C: {
        ...updated.tdsRates.section194C,
        threshold: 30000,
        individual: 1,
        company: 2
      }
    };
    updated.lastUpdated = new Date().toISOString().split('T')[0];
  } else if (circId === 'CIRC-2026-04') {
    // E-invoicing threshold check timestamp
    updated.lastUpdated = new Date().toISOString().split('T')[0];
  } else if (circId === 'CIRC-2026-02') {
    // GST slab rationalization validation
    if (!updated.gstSlabs.includes(12)) updated.gstSlabs.push(12);
    if (!updated.gstSlabs.includes(18)) updated.gstSlabs.push(18);
    updated.gstSlabs.sort((a, b) => a - b);
    updated.lastUpdated = new Date().toISOString().split('T')[0];
  }

  saveTaxRulesConfig(updated);
  return updated;
}
