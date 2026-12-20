import React, { useState, useMemo } from 'react';
import { 
  X, 
  Truck, 
  Download, 
  Copy, 
  Check, 
  CheckCircle2, 
  AlertTriangle, 
  FileText, 
  Search, 
  Filter, 
  ShieldCheck, 
  ExternalLink, 
  Sparkles, 
  Printer, 
  Info, 
  RotateCcw,
  Calendar,
  Building2,
  MapPin,
  Clock,
  QrCode,
  Layers,
  ArrowRight
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { AppData, SalesInvoice } from '../../types';
import { formatCurrency } from '../../utils/storage';
import { 
  EWayBillBulkJsonPayload, 
  EWayBillDocPayload, 
  TransportDetailsConfig, 
  SimulatedEWayBillResult,
  generateBulkEWayBillJson, 
  validateInvoicesForEWayBill, 
  simulateEWayBillGeneration, 
  downloadEWayBillJsonFile,
  resolveInvoiceLocations,
  formatEwbNumberSpaced
} from '../../utils/ewayBill';
import { INDIAN_STATE_CODES } from '../../utils/gstin';
import { AppConfiguration, loadAppConfig } from '../../utils/appConfig';
import { printDomElement } from '../../utils/printReport';
import { exportElementToPdf } from '../../utils/pdfExport';
import { PrintConfigPanel } from '../Common/PrintConfigPanel';
import { BarcodeSvg } from '../Common/BarcodeSvg';

interface EWayBillGeneratorModalProps {
  data: AppData;
  isHindi: boolean;
  initialSelectedInvoiceIds?: string[];
  onClose: () => void;
  onUpdateInvoiceEwbNumber?: (invId: string, ewbNo: string, ewbDate: string) => void;
}

export const EWayBillGeneratorModal: React.FC<EWayBillGeneratorModalProps> = ({
  data,
  isHindi,
  initialSelectedInvoiceIds = [],
  onClose,
  onUpdateInvoiceEwbNumber
}) => {
  const currency = data.company.currency;
  
  // Parse invoice date reliably (supports YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, ISO)
  const parseInvoiceTs = (inv: SalesInvoice): number => {
    const raw = String(inv.date || '').trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
      const ts = new Date(raw.includes('T') ? raw : `${raw}T00:00:00`).getTime();
      if (!isNaN(ts)) return ts;
    }
    const dmy = raw.match(/^(\d{2})[\/\-](\d{2})[\/\-](\d{4})$/);
    if (dmy) {
      const ts = new Date(`${dmy[3]}-${dmy[2]}-${dmy[1]}T00:00:00`).getTime();
      if (!isNaN(ts)) return ts;
    }
    const fallback = Date.parse(raw);
    if (!isNaN(fallback)) return fallback;
    const createdRaw = (inv as unknown as Record<string, unknown>).createdAt;
    return createdRaw ? Date.parse(String(createdRaw)) || 0 : 0;
  };

  // Available eligible invoices sorted with Current / Most Recent first
  const availableInvoices = useMemo(() => {
    return data.invoices
      .filter(i => i.status !== 'CANCELLED')
      .slice()
      .sort((a, b) => {
        const diff = parseInvoiceTs(b) - parseInvoiceTs(a);
        if (diff !== 0) return diff;
        const createdDiff = (Date.parse(String((b as unknown as Record<string, unknown>).createdAt || '')) || 0) -
          (Date.parse(String((a as unknown as Record<string, unknown>).createdAt || '')) || 0);
        if (createdDiff !== 0) return createdDiff;
        return String(b.invoiceNumber || '').localeCompare(String(a.invoiceNumber || ''), undefined, { numeric: true });
      });
  }, [data.invoices]);

  // Identify Current (today) and Recent invoices
  const { todayStartTs, latestInvoiceTs, hasInvoicesNearToday } = useMemo(() => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const latest = availableInvoices.length > 0 ? parseInvoiceTs(availableInvoices[0]) : 0;
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    const nearToday = availableInvoices.some(inv => {
      const ts = parseInvoiceTs(inv);
      return ts > 0 && Math.abs(start - ts) <= thirtyDaysMs;
    });
    return { todayStartTs: start, latestInvoiceTs: latest, hasInvoicesNearToday: nearToday };
  }, [availableInvoices]);

  const getInvoiceRecencyTag = (inv: SalesInvoice): 'CURRENT' | 'RECENT' | null => {
    const ts = parseInvoiceTs(inv);
    if (!ts) return null;
    const oneDayMs = 24 * 60 * 60 * 1000;
    if (ts >= todayStartTs && ts < todayStartTs + oneDayMs) return 'CURRENT';
    const refTs = hasInvoicesNearToday ? todayStartTs : latestInvoiceTs;
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    if (refTs > 0 && refTs - ts <= thirtyDaysMs && ts <= refTs + oneDayMs) {
      if (!hasInvoicesNearToday && ts === latestInvoiceTs) return 'CURRENT';
      return 'RECENT';
    }
    return null;
  };

  // Selected invoices state: pre-select ONLY when opened from a specific invoice; otherwise start with 0 selected
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    if (initialSelectedInvoiceIds.length > 0) {
      const validSet = new Set(availableInvoices.map(i => i.id));
      return initialSelectedInvoiceIds.filter(id => validSet.has(id));
    }
    return [];
  });

  // Filter & Search in selection table
  const [tableSearch, setTableSearch] = useState('');
  const [tableFilter, setTableFilter] = useState<'RECENT' | 'OVER_50K' | 'ALL'>('ALL');

  // Active Tab: 'selection' | 'transport' | 'json' | 'simulation'
  const [activeTab, setActiveTab] = useState<'selection' | 'transport' | 'json' | 'simulation'>('selection');

  // Global Transport Details Config (Part-B)
  const [transportConfig, setTransportConfig] = useState<TransportDetailsConfig>({
    supplyType: 'O',
    transMode: '1', // 1: Road
    vehicleNo: '',
    vehicleType: 'R', // Regular
    transporterId: '',
    transporterName: '',
    transDocNo: '',
    transDocDate: new Date().toISOString().split('T')[0],
    distanceKm: 0,
    subSupplyType: '1', // Supply
    subSupplyDesc: '',
    transactionType: 1, // Regular
    docType: 'INV'
  });

  // Per-invoice custom overrides (optional)
  const [customConfigs, setCustomConfigs] = useState<Record<string, Partial<TransportDetailsConfig>>>({});
  const [activePreviewInvoiceId, setActivePreviewInvoiceId] = useState<string>('');

  // Simulation Results
  const [simulatedBills, setSimulatedBills] = useState<SimulatedEWayBillResult[]>([]);
  const [copiedJson, setCopiedJson] = useState(false);
  const [savedToInvoices, setSavedToInvoices] = useState(false);
  const [ewbPrintConfig, setEwbPrintConfig] = useState<AppConfiguration>(() => loadAppConfig());
  const [showEwbPrintConfig, setShowEwbPrintConfig] = useState(false);

  // Track whether user manually overrode distance
  const [isDistanceManual, setIsDistanceManual] = useState(false);

  // Editable 6-digit Pincode overrides for Dispatch From (supplier) & Ship To (per invoice)
  const [fromPincodeOverride, setFromPincodeOverride] = useState<string>('');
  const [toPincodeOverrides, setToPincodeOverrides] = useState<Record<string, string>>({});

  // Official NIC 12-digit E-Way Bill No. entered manually after uploading JSON on ewaybillgst.gov.in
  const [officialEwbNos, setOfficialEwbNos] = useState<Record<string, string>>({});

  // Selected Invoices Objects
  const selectedInvoices = useMemo(() => {
    return availableInvoices.filter(i => selectedIds.includes(i.id));
  }, [availableInvoices, selectedIds]);

  // Active invoice shown inside the official NIC Entry Form
  const activeInvoice = useMemo(() => {
    if (activePreviewInvoiceId) {
      const found = selectedInvoices.find(i => i.id === activePreviewInvoiceId);
      if (found) return found;
    }
    return selectedInvoices[0];
  }, [selectedInvoices, activePreviewInvoiceId]);

  const activeToPinOverride = activeInvoice ? (toPincodeOverrides[activeInvoice.id] ?? '') : '';

  // Primary selected invoice location & PIN-to-PIN auto distance
  const primaryLocation = useMemo(() => {
    return resolveInvoiceLocations(activeInvoice, data.company, {
      fromPincode: fromPincodeOverride.length === 6 ? fromPincodeOverride : undefined,
      toPincode: activeToPinOverride.length === 6 ? activeToPinOverride : undefined,
    });
  }, [activeInvoice, data.company, fromPincodeOverride, activeToPinOverride]);

  const effectiveAutoDistance = primaryLocation.distInfo.distanceKm;

  const handleRecalculateDistance = () => {
    setIsDistanceManual(false);
    setTransportConfig(prev => ({ ...prev, distanceKm: effectiveAutoDistance }));
  };

  // Combined configurations for each selected invoice
  const combinedConfigs = useMemo(() => {
    const map: Record<string, Partial<TransportDetailsConfig>> = {};
    selectedInvoices.forEach(inv => {
      const invToPin = toPincodeOverrides[inv.id] ?? '';
      const invLoc = resolveInvoiceLocations(inv, data.company, {
        fromPincode: fromPincodeOverride.length === 6 ? fromPincodeOverride : undefined,
        toPincode: invToPin.length === 6 ? invToPin : undefined,
      });
      const distToUse =
        isDistanceManual && transportConfig.distanceKm && transportConfig.distanceKm > 0
          ? transportConfig.distanceKm
          : invLoc.distInfo.distanceKm;

      map[inv.id] = {
        ...transportConfig,
        fromPincode: fromPincodeOverride.length === 6 ? fromPincodeOverride : undefined,
        toPincode: invToPin.length === 6 ? invToPin : undefined,
        distanceKm: distToUse,
        ...(customConfigs[inv.id] || {})
      };
    });
    return map;
  }, [selectedInvoices, transportConfig, customConfigs, data.company, isDistanceManual, fromPincodeOverride, toPincodeOverrides]);

  // Generate Current JSON Payload
  const currentJsonPayload: EWayBillBulkJsonPayload = useMemo(() => {
    return generateBulkEWayBillJson(selectedInvoices, data.company, combinedConfigs);
  }, [selectedInvoices, data.company, combinedConfigs]);

  // Validation Issues
  const validationIssues = useMemo(() => {
    return validateInvoicesForEWayBill(selectedInvoices, data.company, combinedConfigs);
  }, [selectedInvoices, data.company, combinedConfigs]);

  const hasValidationErrors = validationIssues.some(i => i.severity === 'error');

  // Active document payload matching the currently previewed invoice in Step 2 Entry Form
  const activeDocPayload: EWayBillDocPayload | undefined = useMemo(() => {
    if (!activeInvoice) return currentJsonPayload.billLists[0];
    const idx = selectedInvoices.findIndex(i => i.id === activeInvoice.id);
    return idx >= 0 ? currentJsonPayload.billLists[idx] : currentJsonPayload.billLists[0];
  }, [activeInvoice, selectedInvoices, currentJsonPayload]);

  // Handle invoice toggle
  const toggleInvoiceSelect = (id: string) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleToggleHeaderCheckbox = () => {
    if (selectedIds.length > 0 && selectedIds.length === availableInvoices.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(availableInvoices.map(i => i.id));
    }
  };

  const handleSelectAll = () => {
    setSelectedIds(availableInvoices.map(i => i.id));
  };

  const handleDeselectAll = () => {
    setSelectedIds([]);
  };

  const handleSelectLatest = () => {
    if (availableInvoices.length > 0) {
      setSelectedIds([availableInvoices[0].id]);
    }
  };

  const handleSelectOver50k = () => {
    const overFifty = availableInvoices.filter(i => i.grandTotal >= 50000).map(i => i.id);
    setSelectedIds(overFifty);
  };

  const totalRecentCount = useMemo(() => {
    return availableInvoices.filter(inv => getInvoiceRecencyTag(inv) !== null).length;
  }, [availableInvoices, todayStartTs, latestInvoiceTs, hasInvoicesNearToday]);

  // Filtered invoices for the selection table (already sorted Current / Most Recent first)
  const displayedInvoices = useMemo(() => {
    return availableInvoices.filter(inv => {
      // Search check
      const q = tableSearch.toLowerCase().trim();
      const matchSearch = !q || 
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.partyName.toLowerCase().includes(q) ||
        (inv.partyGstin && inv.partyGstin.toLowerCase().includes(q)) ||
        (inv.placeOfSupply && inv.placeOfSupply.toLowerCase().includes(q));

      if (!matchSearch) return false;

      // Filter check
      if (tableFilter === 'RECENT') return getInvoiceRecencyTag(inv) !== null;
      if (tableFilter === 'OVER_50K') return inv.grandTotal >= 50000;
      return true;
    });
  }, [availableInvoices, tableSearch, tableFilter, todayStartTs, latestInvoiceTs, hasInvoicesNearToday]);

  // Handle Copy JSON
  const handleCopyJson = () => {
    const jsonString = JSON.stringify(currentJsonPayload, null, 2);
    navigator.clipboard.writeText(jsonString);
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 3000);
  };

  // Handle Download JSON
  const handleDownloadJson = () => {
    downloadEWayBillJsonFile(currentJsonPayload);
  };

  // Handle Portal Simulation
  const handleRunSimulation = () => {
    const results = currentJsonPayload.billLists.map(doc => simulateEWayBillGeneration(doc));
    setSimulatedBills(results);
    setActiveTab('simulation');
  };

  // Save generated (or entered official 12-digit) e-Way bill numbers back to invoices
  const handleSaveEwbToInvoices = () => {
    if (!onUpdateInvoiceEwbNumber) return;
    simulatedBills.forEach(sim => {
      const matchInv = selectedInvoices.find(i => i.invoiceNumber === sim.docNo);
      if (matchInv) {
        const enteredOfficial = (officialEwbNos[sim.ewayBillNo] || '').replace(/\D/g, '');
        const finalEwbNo = enteredOfficial.length === 12 ? enteredOfficial : sim.ewayBillNo;
        onUpdateInvoiceEwbNumber(matchInv.id, finalEwbNo, sim.ewayBillDate);
      }
    });
    setSavedToInvoices(true);
    setTimeout(() => setSavedToInvoices(false), 4000);
  };

  // Metrics
  const totalSelectedValue = selectedInvoices.reduce((sum, i) => sum + i.grandTotal, 0);
  const totalMandatoryCount = availableInvoices.filter(i => i.grandTotal >= 50000).length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="hv-surface border border-[var(--border-primary)] rounded-2xl w-full max-w-5xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden text-[var(--text-primary)]">
        
        {/* Top Header */}
        <div className="p-4 hv-elevated border-b border-[var(--border-primary)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl hv-pill-indigo border flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-[var(--text-primary)]">
                  {isHindi ? 'जीएसटी ई-वे बिल JSON जेनरेटर एवं पोर्टल सिमुलेटर' : 'GST e-Way Bill JSON Generator & Portal Tool'}
                </h3>
                <span className="text-[10px] hv-pill-emerald font-bold px-2 py-0.5 rounded border font-mono">
                  NIC v1.0.0421
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                {isHindi 
                  ? 'भारत सरकार के ई-वे बिल पोर्टल (ewaybillgst.gov.in) के प्रारूप अनुसार बल्क JSON जनरेशन' 
                  : 'Generate bulk e-Way Bill JSON formatted for National Informatics Centre (NIC) portal bulk upload'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href="https://ewaybillgst.gov.in"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:flex items-center gap-1.5 text-[11px] hv-surface hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-primary)] px-3 py-1.5 rounded-xl transition cursor-pointer font-semibold"
              title="Open Official NIC e-Way Bill Portal"
            >
              <ExternalLink className="w-3.5 h-3.5 text-indigo-500" />
              <span>{isHindi ? 'पोर्टल खोलें' : 'NIC Portal'}</span>
            </a>
            <button
              onClick={onClose}
              className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] hv-surface hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] rounded-lg transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Top Workflow Tabs */}
        <div className="flex border-b border-[var(--border-primary)] hv-elevated px-4 pt-2 gap-2 text-xs font-bold overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('selection')}
            className={`pb-2.5 px-3 flex items-center gap-1.5 border-b-2 transition cursor-pointer shrink-0 ${
              activeTab === 'selection'
                ? 'border-indigo-500 hv-pill-indigo rounded-t-lg'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-indigo-500" />
            <span>{isHindi ? '1. इनवॉइस चयन (Part-A)' : '1. Invoices Selection'}</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full hv-pill-indigo border font-mono ml-1">
              {selectedIds.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('transport')}
            className={`pb-2.5 px-3 flex items-center gap-1.5 border-b-2 transition cursor-pointer shrink-0 ${
              activeTab === 'transport'
                ? 'border-amber-500 hv-pill-amber rounded-t-lg'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Truck className="w-3.5 h-3.5 text-amber-500" />
            <span>{isHindi ? '2. ई-वे बिल एंट्री फॉर्म' : '2. e-Way Bill Entry Form'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('json')}
            className={`pb-2.5 px-3 flex items-center gap-1.5 border-b-2 transition cursor-pointer shrink-0 ${
              activeTab === 'json'
                ? 'border-emerald-500 hv-pill-emerald rounded-t-lg'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Download className="w-3.5 h-3.5 text-emerald-500" />
            <span>{isHindi ? '3. JSON डाउनलोड व सत्यापन' : '3. JSON & Schema'}</span>
            {hasValidationErrors && (
              <span className="w-2 h-2 rounded-full bg-rose-500 ml-1" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('simulation')}
            className={`pb-2.5 px-3 flex items-center gap-1.5 border-b-2 transition cursor-pointer shrink-0 ${
              activeTab === 'simulation'
                ? 'border-sky-500 hv-pill-sky rounded-t-lg'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-sky-500" />
            <span>{isHindi ? '4. पोर्टल सिमुलेशन व ई-वे बिल' : '4. Portal Simulation'}</span>
            {simulatedBills.length > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full hv-pill-sky border font-mono ml-1">
                {simulatedBills.length}
              </span>
            )}
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-5 text-xs flex-1">
          
          {/* TAB 1: INVOICE SELECTION & PART-A */}
          {activeTab === 'selection' && (
            <div className="space-y-4">
              {/* Summary Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 hv-elevated rounded-xl border border-[var(--border-subtle)]">
                  <div className="text-[10px] uppercase font-bold text-[var(--text-muted)]">{isHindi ? 'कुल आउटवर्ड इनवॉइस' : 'Total Outward Invoices'}</div>
                  <div className="text-lg font-bold text-[var(--text-primary)] mt-0.5">{availableInvoices.length}</div>
                </div>

                <div className="p-3 hv-pill-amber rounded-xl border">
                  <div className="text-[10px] uppercase font-bold">{isHindi ? 'ई-वे बिल अनिवार्य (> ₹50k)' : 'Mandatory (> ₹50k)'}</div>
                  <div className="text-lg font-bold text-amber-500 mt-0.5">{totalMandatoryCount} <span className="text-xs font-normal">invoices</span></div>
                </div>

                <div className="p-3 hv-pill-indigo rounded-xl border">
                  <div className="text-[10px] uppercase font-bold">{isHindi ? 'चयनित इनवॉइस' : 'Selected for e-Way Bill'}</div>
                  <div className="text-lg font-bold text-indigo-500 mt-0.5">{selectedIds.length} <span className="text-xs font-normal">of {availableInvoices.length}</span></div>
                </div>

                <div className="p-3 hv-pill-emerald rounded-xl border">
                  <div className="text-[10px] uppercase font-bold">{isHindi ? 'चयनित माल मूल्य' : 'Total Consignment Value'}</div>
                  <div className="text-lg font-bold text-emerald-500 mt-0.5 font-mono">{formatCurrency(totalSelectedValue, currency)}</div>
                </div>
              </div>

              {/* Search, Quick Filter Tabs & One-Click Selection Toolbar */}
              <div className="hv-elevated p-3 rounded-xl border border-[var(--border-subtle)] space-y-2.5">
                <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[var(--text-muted)]" />
                    <input
                      type="text"
                      value={tableSearch}
                      onChange={(e) => setTableSearch(e.target.value)}
                      placeholder={isHindi ? 'इनवॉइस #, पार्टी या स्थान खोजें...' : 'Search Invoice #, party name, or POS...'}
                      className="w-full hv-input border rounded-lg pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  {/* Quick Filter Tabs */}
                  <div className="flex items-center gap-1 hv-surface p-1 rounded-lg border border-[var(--border-primary)] text-[11px] flex-wrap">
                    <button
                      type="button"
                      onClick={() => setTableFilter('RECENT')}
                      className={`px-2.5 py-1 rounded font-semibold cursor-pointer transition ${tableFilter === 'RECENT' ? 'bg-indigo-600 text-white hv-keep-white' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}
                    >
                      {isHindi ? `हाल के / वर्तमान (${totalRecentCount})` : `Current / Recent (${totalRecentCount})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTableFilter('OVER_50K')}
                      className={`px-2.5 py-1 rounded font-semibold cursor-pointer transition ${tableFilter === 'OVER_50K' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-amber-500 hover:text-amber-600'}`}
                    >
                      {isHindi ? `अनिवार्य >₹50k (${totalMandatoryCount})` : `Mandatory >₹50k (${totalMandatoryCount})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTableFilter('ALL')}
                      className={`px-2.5 py-1 rounded font-semibold cursor-pointer transition ${tableFilter === 'ALL' ? 'bg-indigo-600 text-white hv-keep-white' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}
                    >
                      {isHindi ? `सभी इनवॉइस (${availableInvoices.length})` : `All Invoices (${availableInvoices.length})`}
                    </button>
                  </div>
                </div>

                {/* One-Click Selection Buttons + Live Counter */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={availableInvoices.length === 0}
                      onClick={handleSelectLatest}
                      className="text-[11px] hv-pill-indigo border px-2.5 py-1 rounded-lg font-bold transition cursor-pointer hover:opacity-90 disabled:opacity-40"
                    >
                      {isHindi ? 'नवीनतम चुनें (1)' : 'Select Latest (1)'}
                    </button>
                    <button
                      type="button"
                      disabled={totalMandatoryCount === 0}
                      onClick={handleSelectOver50k}
                      className="text-[11px] hv-pill-amber border px-2.5 py-1 rounded-lg font-bold transition cursor-pointer hover:opacity-90 disabled:opacity-40"
                    >
                      {isHindi ? '⚡ >₹50k चुनें' : 'Select >₹50k'}
                    </button>
                    <button
                      type="button"
                      disabled={availableInvoices.length === 0}
                      onClick={handleSelectAll}
                      className="text-[11px] hv-surface border border-[var(--border-primary)] text-[var(--text-primary)] px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer hover:bg-[var(--bg-hover)] disabled:opacity-40"
                    >
                      {isHindi ? 'सभी चुनें' : 'Select All'}
                    </button>
                    <button
                      type="button"
                      disabled={selectedIds.length === 0}
                      onClick={handleDeselectAll}
                      className="text-[11px] hv-surface border border-[var(--border-primary)] text-[var(--text-muted)] hover:text-rose-500 px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer hover:bg-[var(--bg-hover)] disabled:opacity-40"
                    >
                      {isHindi ? 'सभी हटाएँ' : 'Deselect All'}
                    </button>
                  </div>

                  <div className={`text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg border ${
                    selectedIds.length > 0 ? 'hv-pill-emerald' : 'hv-pill-slate'
                  }`}>
                    {isHindi
                      ? `${selectedIds.length} / ${availableInvoices.length} चयनित`
                      : `${selectedIds.length} of ${availableInvoices.length} selected`}
                  </div>
                </div>
              </div>

              {/* Invoices Selection Table */}
              <div className="hv-surface border border-[var(--border-primary)] rounded-xl overflow-hidden shadow">
                <div className="overflow-x-auto max-h-72">
                  <table className="w-full text-left text-xs text-[var(--text-secondary)]">
                    <thead className="hv-elevated text-[var(--text-muted)] text-[10px] uppercase font-bold sticky top-0 z-10 border-b border-[var(--border-primary)]">
                      <tr>
                        <th className="p-3 w-10 text-center">
                          <input
                            type="checkbox"
                            checked={selectedIds.length > 0 && selectedIds.length === availableInvoices.length}
                            onChange={handleToggleHeaderCheckbox}
                            className="w-4 h-4 accent-indigo-600 rounded cursor-pointer"
                          />
                        </th>
                        <th className="p-3">Invoice # / Date</th>
                        <th className="p-3">Customer Party & GSTIN</th>
                        <th className="p-3">Place of Supply</th>
                        <th className="p-3 text-center">Items & HSN</th>
                        <th className="p-3 text-right">Taxable & Tax</th>
                        <th className="p-3 text-right">Invoice Grand Total</th>
                        <th className="p-3 text-center">e-Way Bill Rule</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {displayedInvoices.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="p-6 text-center text-[var(--text-muted)]">
                            {isHindi ? 'कोई इनवॉइस नहीं मिला।' : 'No matching sales invoices found.'}
                          </td>
                        </tr>
                      ) : (
                        displayedInvoices.map(inv => {
                          const isSelected = selectedIds.includes(inv.id);
                          const isOver50k = inv.grandTotal >= 50000;
                          const recencyTag = getInvoiceRecencyTag(inv);
                          return (
                            <tr
                              key={inv.id}
                              onClick={() => toggleInvoiceSelect(inv.id)}
                              className={`hover:bg-[var(--bg-hover)] cursor-pointer transition ${
                                isSelected ? 'bg-indigo-500/10' : ''
                              }`}
                            >
                              <td className="p-3 text-center" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleInvoiceSelect(inv.id)}
                                  className="w-4 h-4 accent-indigo-600 rounded cursor-pointer"
                                />
                              </td>
                              <td className="p-3">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold text-[var(--text-primary)] font-mono">{inv.invoiceNumber}</span>
                                  {recencyTag === 'CURRENT' && (
                                    <span className="text-[9px] hv-pill-emerald border px-1.5 py-0.2 rounded font-bold uppercase tracking-wide">
                                      Current
                                    </span>
                                  )}
                                  {recencyTag === 'RECENT' && (
                                    <span className="text-[9px] hv-pill-sky border px-1.5 py-0.2 rounded font-bold uppercase tracking-wide">
                                      Recent
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-[var(--text-muted)]">{inv.date}</div>
                              </td>
                              <td className="p-3">
                                <div className="font-semibold text-[var(--text-primary)]">{inv.partyName}</div>
                                <div className="text-[10px] text-[var(--text-muted)] font-mono">
                                  {inv.partyGstin ? inv.partyGstin : <span className="text-[var(--text-muted)] italic">Unregistered (URP)</span>}
                                </div>
                              </td>
                              <td className="p-3">
                                <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                  inv.isInterState ? 'hv-pill-purple' : 'hv-pill-slate'
                                }`}>
                                  {inv.placeOfSupply || inv.partyState || '—'}
                                </span>
                              </td>
                              <td className="p-3 text-center">
                                <span className="hv-elevated border border-[var(--border-subtle)] text-[var(--text-secondary)] px-2 py-0.5 rounded text-[11px] font-mono">
                                  {inv.items?.length || 1} items
                                </span>
                              </td>
                              <td className="p-3 text-right font-mono">
                                <div className="text-[var(--text-primary)]">{formatCurrency(inv.subtotal - inv.totalDiscount, currency)}</div>
                                <div className="text-[10px] text-[var(--text-muted)]">Tax: {formatCurrency(inv.totalTax, currency)}</div>
                              </td>
                              <td className="p-3 text-right">
                                <div className="font-extrabold text-amber-500 font-mono text-sm">
                                  {formatCurrency(inv.grandTotal, currency)}
                                </div>
                              </td>
                              <td className="p-3 text-center">
                                {isOver50k ? (
                                  <span className="hv-pill-amber border text-[10px] px-2 py-0.5 rounded font-bold">
                                    MANDATORY
                                  </span>
                                ) : (
                                  <span className="hv-pill-slate border text-[10px] px-2 py-0.5 rounded font-medium">
                                    OPTIONAL
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="text-[var(--text-muted)] text-xs">
                  {selectedIds.length === 0 ? (
                    <span className="text-rose-500 font-semibold">{isHindi ? 'कृपया कम से कम एक इनवॉइस चुनें।' : 'Please select at least 1 invoice to proceed.'}</span>
                  ) : (
                    <span>
                      {isHindi ? `${selectedIds.length} इनवॉइस चयनित (कुल मूल्य: ${formatCurrency(totalSelectedValue, currency)})` : `${selectedIds.length} invoice(s) selected (Total: ${formatCurrency(totalSelectedValue, currency)})`}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={selectedIds.length === 0}
                    onClick={() => setActiveTab('transport')}
                    className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white hv-keep-white font-bold text-xs px-5 py-2.5 rounded-xl transition flex items-center gap-1.5 shadow-lg shadow-indigo-600/20 cursor-pointer"
                  >
                    <span>{isHindi ? 'परिवहन विवरण भरें (Next: Part-B)' : 'Next: Transport Details'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: OFFICIAL NIC E-WAYBILL ENTRY FORM */}
          {activeTab === 'transport' && (
            <div className="space-y-4">
              {/* Official NIC White Boxed Entry Form */}
              <div className="bg-white text-slate-900 border-2 border-[#0b4f8a] rounded-lg overflow-hidden shadow-md">
                {/* Official NIC Top Banner */}
                <div className="bg-[#0b4f8a] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#f59e0b]">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-white text-[#0b4f8a] font-black flex items-center justify-center text-[11px] shrink-0 border border-amber-300">
                      GST
                    </div>
                    <div>
                      <div className="text-[10px] tracking-wider uppercase text-sky-100 font-semibold">
                        Goods and Services Tax — e-Way Bill System
                      </div>
                      <h4 className="text-sm sm:text-base font-extrabold tracking-wide leading-tight">
                        E-WAYBILL ENTRY FORM
                      </h4>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    {selectedInvoices.length > 1 && (
                      <select
                        value={activeInvoice?.id || ''}
                        onChange={(e) => setActivePreviewInvoiceId(e.target.value)}
                        aria-label="Preview selected invoice"
                        className="bg-white text-slate-900 border border-sky-200 rounded px-2 py-1 text-[11px] font-mono font-bold focus:outline-none"
                      >
                        {selectedInvoices.map((inv, idx) => (
                          <option key={inv.id} value={inv.id}>
                            #{idx + 1}: {inv.invoiceNumber} — {inv.partyName}
                          </option>
                        ))}
                      </select>
                    )}
                    <span className="bg-white/15 border border-white/30 px-2 py-0.5 rounded font-mono text-[10px] font-semibold">
                      {selectedInvoices.length} Selected
                    </span>
                    <a
                      href="https://ewaybillgst.gov.in"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold px-2.5 py-1 rounded inline-flex items-center gap-1 transition"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>ewaybillgst.gov.in</span>
                    </a>
                  </div>
                </div>

                <div className="p-3 sm:p-4 space-y-3 text-[11px]">
                  {/* Section 1: Transaction Details */}
                  <div className="border border-slate-300 rounded overflow-hidden">
                    <div className="bg-[#e8f1fa] border-b border-slate-300 px-3 py-1.5 font-extrabold text-[#0b4f8a] text-[11px] uppercase tracking-wide flex items-center justify-between">
                      <span>Transaction Details</span>
                      <span className="text-[10px] font-normal text-slate-600 normal-case">
                        Auto-filled from {activeDocPayload?.docNo || 'selected invoice'}
                      </span>
                    </div>
                    <div className="p-3 space-y-3 bg-white">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {/* Supply Type */}
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="font-bold text-slate-700 w-28 shrink-0">
                            Supply Type <span className="text-rose-600">*</span>
                          </span>
                          <div className="flex items-center gap-4">
                            <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-800">
                              <input
                                type="radio"
                                name="nic-supply-type"
                                checked={(transportConfig.supplyType || 'O') === 'O'}
                                onChange={() => setTransportConfig(prev => ({ ...prev, supplyType: 'O' }))}
                                className="accent-[#0b4f8a]"
                              />
                              <span>Outward</span>
                            </label>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-800">
                              <input
                                type="radio"
                                name="nic-supply-type"
                                checked={transportConfig.supplyType === 'I'}
                                onChange={() => setTransportConfig(prev => ({ ...prev, supplyType: 'I' }))}
                                className="accent-[#0b4f8a]"
                              />
                              <span>Inward</span>
                            </label>
                          </div>
                        </div>

                        {/* Sub Type */}
                        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                          <label className="font-bold text-slate-700 w-28 shrink-0">
                            Sub Type <span className="text-rose-600">*</span>
                          </label>
                          <select
                            value={transportConfig.subSupplyType || '1'}
                            onChange={(e) => setTransportConfig(prev => ({ ...prev, subSupplyType: e.target.value }))}
                            className="flex-1 min-w-[160px] bg-white border border-slate-300 rounded px-2.5 py-1.5 text-[11px] font-medium text-slate-900 focus:border-[#0b4f8a] focus:outline-none"
                          >
                            <option value="1">Supply</option>
                            <option value="3">Export</option>
                            <option value="4">Job Work</option>
                            <option value="5">For Own Use</option>
                            <option value="7">Sales Return</option>
                            <option value="8">Others</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1 border-t border-slate-200">
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">
                            Document Type <span className="text-rose-600">*</span>
                          </label>
                          <select
                            value={transportConfig.docType || 'INV'}
                            onChange={(e) => setTransportConfig(prev => ({ ...prev, docType: e.target.value as TransportDetailsConfig['docType'] }))}
                            className="w-full bg-white border border-slate-300 rounded px-2 py-1.5 text-[11px] font-medium text-slate-900 focus:border-[#0b4f8a] focus:outline-none"
                          >
                            <option value="INV">Tax Invoice</option>
                            <option value="CHL">Delivery Challan</option>
                            <option value="BIL">Bill of Supply</option>
                            <option value="BOE">Bill of Entry</option>
                            <option value="OTH">Others</option>
                          </select>
                        </div>

                        <div>
                          <label className="block font-bold text-slate-700 mb-1">
                            Document No. <span className="text-rose-600">*</span>
                          </label>
                          <input
                            type="text"
                            readOnly
                            value={activeDocPayload?.docNo || '—'}
                            className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1.5 font-mono font-bold text-slate-900"
                          />
                        </div>

                        <div>
                          <label className="block font-bold text-slate-700 mb-1">
                            Document Date <span className="text-rose-600">*</span>
                          </label>
                          <input
                            type="text"
                            readOnly
                            value={activeDocPayload?.docDate || '—'}
                            className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1.5 font-mono font-semibold text-slate-900"
                          />
                        </div>

                        <div>
                          <label className="block font-bold text-slate-700 mb-1">
                            Transaction Type <span className="text-rose-600">*</span>
                          </label>
                          <select
                            value={transportConfig.transactionType || 1}
                            onChange={(e) => setTransportConfig(prev => ({ ...prev, transactionType: parseInt(e.target.value, 10) || 1 }))}
                            className="w-full bg-white border border-slate-300 rounded px-2 py-1.5 text-[11px] font-medium text-slate-900 focus:border-[#0b4f8a] focus:outline-none"
                          >
                            <option value={1}>Regular</option>
                            <option value={2}>Bill To - Ship To</option>
                            <option value={3}>Bill From - Dispatch From</option>
                            <option value={4}>Combination of 2 and 3</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Section 2: Two-Column Address Cards (Bill From + Dispatch From | Bill To + Ship To) */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {/* Left: Bill From & Dispatch From */}
                    <div className="border border-slate-300 rounded overflow-hidden">
                      <div className="bg-[#e8f1fa] border-b border-slate-300 px-3 py-1.5 font-extrabold text-[#0b4f8a] text-[11px] uppercase tracking-wide">
                        Bill From &amp; Dispatch From
                      </div>
                      <div className="p-3 grid grid-cols-3 gap-y-2 gap-x-2 text-[11px] bg-white">
                        <span className="font-bold text-slate-600">Name</span>
                        <span className="col-span-2 font-bold text-slate-950 bg-slate-50 border border-slate-200 rounded px-2 py-1">
                          {activeDocPayload?.fromTrdName || data.company.name || '—'}
                        </span>

                        <span className="font-bold text-slate-600">GSTIN</span>
                        <span className="col-span-2 font-mono font-bold text-slate-950 bg-slate-50 border border-slate-200 rounded px-2 py-1">
                          {activeDocPayload?.fromGstin || data.company.gstin || '—'}
                        </span>

                        <span className="font-bold text-slate-600">State</span>
                        <span className="col-span-2 text-slate-900 bg-slate-50 border border-slate-200 rounded px-2 py-1">
                          {primaryLocation.fromStateName
                            ? `${String(primaryLocation.fromStateCode).padStart(2, '0')} - ${primaryLocation.fromStateName}`
                            : '—'}
                        </span>

                        <div className="col-span-3 border-t border-dashed border-slate-300 pt-2 mt-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#0b4f8a]">
                          Dispatch From
                        </div>

                        <span className="font-bold text-slate-600">Address</span>
                        <span className="col-span-2 text-slate-900 bg-slate-50 border border-slate-200 rounded px-2 py-1 break-words">
                          {activeDocPayload?.fromAddr1 || data.company.address || '—'}
                        </span>

                        <span className="font-bold text-slate-600">Place</span>
                        <span className="col-span-2 text-slate-900 bg-slate-50 border border-slate-200 rounded px-2 py-1">
                          {activeDocPayload?.fromPlace || primaryLocation.fromPlace || '—'}
                        </span>

                        <span className="font-bold text-slate-600 self-center">Pincode</span>
                        <div className="col-span-2">
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={
                              fromPincodeOverride !== ''
                                ? fromPincodeOverride
                                : primaryLocation.fromPincode > 0
                                ? String(primaryLocation.fromPincode)
                                : ''
                            }
                            onChange={(e) => {
                              const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                              setFromPincodeOverride(digits);
                              if (digits.length === 6) {
                                setIsDistanceManual(false);
                              }
                            }}
                            placeholder="Enter 6-digit PIN"
                            aria-label="Dispatch From 6-digit Pincode"
                            className="w-full bg-white border border-slate-300 rounded px-2 py-1 font-mono font-bold text-slate-950 focus:border-[#0b4f8a] focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Right: Bill To & Ship To */}
                    <div className="border border-slate-300 rounded overflow-hidden">
                      <div className="bg-[#e8f1fa] border-b border-slate-300 px-3 py-1.5 font-extrabold text-[#0b4f8a] text-[11px] uppercase tracking-wide">
                        Bill To &amp; Ship To
                      </div>
                      <div className="p-3 grid grid-cols-3 gap-y-2 gap-x-2 text-[11px] bg-white">
                        <span className="font-bold text-slate-600">Name</span>
                        <span className="col-span-2 font-bold text-slate-950 bg-slate-50 border border-slate-200 rounded px-2 py-1">
                          {activeDocPayload?.toTrdName || activeInvoice?.partyName || '—'}
                        </span>

                        <span className="font-bold text-slate-600">GSTIN</span>
                        <span className="col-span-2 font-mono font-bold text-slate-950 bg-slate-50 border border-slate-200 rounded px-2 py-1">
                          {activeDocPayload?.toGstin || 'URP'}
                        </span>

                        <span className="font-bold text-slate-600">State</span>
                        <span className="col-span-2 text-slate-900 bg-slate-50 border border-slate-200 rounded px-2 py-1">
                          {primaryLocation.toStateName
                            ? `${String(primaryLocation.toStateCode).padStart(2, '0')} - ${primaryLocation.toStateName}`
                            : '—'}
                        </span>

                        <div className="col-span-3 border-t border-dashed border-slate-300 pt-2 mt-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#0b4f8a]">
                          Ship To
                        </div>

                        <span className="font-bold text-slate-600">Address</span>
                        <span className="col-span-2 text-slate-900 bg-slate-50 border border-slate-200 rounded px-2 py-1 break-words">
                          {activeInvoice?.shippingAddress || activeDocPayload?.toAddr1 || activeInvoice?.partyAddress || '—'}
                        </span>

                        <span className="font-bold text-slate-600">Place</span>
                        <span className="col-span-2 text-slate-900 bg-slate-50 border border-slate-200 rounded px-2 py-1">
                          {activeDocPayload?.toPlace || primaryLocation.toPlace || '—'}
                        </span>

                        <span className="font-bold text-slate-600 self-center">Pincode</span>
                        <div className="col-span-2">
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={
                              activeInvoice && Object.prototype.hasOwnProperty.call(toPincodeOverrides, activeInvoice.id)
                                ? toPincodeOverrides[activeInvoice.id]
                                : primaryLocation.toPincode > 0
                                ? String(primaryLocation.toPincode)
                                : ''
                            }
                            onChange={(e) => {
                              const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                              if (activeInvoice) {
                                setToPincodeOverrides(prev => ({ ...prev, [activeInvoice.id]: digits }));
                              }
                              if (digits.length === 6) {
                                setIsDistanceManual(false);
                              }
                            }}
                            placeholder="Enter 6-digit PIN"
                            aria-label="Ship To 6-digit Pincode"
                            className="w-full bg-white border border-slate-300 rounded px-2 py-1 font-mono font-bold text-slate-950 focus:border-[#0b4f8a] focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Section 3: Item Details Table */}
                  <div className="border border-slate-300 rounded overflow-hidden">
                    <div className="bg-[#e8f1fa] border-b border-slate-300 px-3 py-1.5 font-extrabold text-[#0b4f8a] text-[11px] uppercase tracking-wide flex items-center justify-between">
                      <span>Item Details</span>
                      <span className="text-[10px] font-mono text-slate-700 font-semibold normal-case">
                        {activeDocPayload?.itemList?.length || 0} line item(s)
                      </span>
                    </div>
                    <div className="overflow-x-auto bg-white">
                      <table className="w-full border-collapse text-left text-[11px]">
                        <thead className="bg-slate-100 text-slate-700 border-b border-slate-300">
                          <tr>
                            <th className="px-2.5 py-1.5 border-r border-slate-200 font-bold">Product Name</th>
                            <th className="px-2.5 py-1.5 border-r border-slate-200 font-bold">Description</th>
                            <th className="px-2.5 py-1.5 border-r border-slate-200 font-bold text-center">HSN</th>
                            <th className="px-2.5 py-1.5 border-r border-slate-200 font-bold text-right">Quantity</th>
                            <th className="px-2.5 py-1.5 border-r border-slate-200 font-bold text-center">Unit</th>
                            <th className="px-2.5 py-1.5 border-r border-slate-200 font-bold text-right">Taxable Value (Rs.)</th>
                            <th className="px-2.5 py-1.5 border-r border-slate-200 font-bold text-center">CGST + SGST (%)</th>
                            <th className="px-2.5 py-1.5 font-bold text-center">IGST (%)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {(activeDocPayload?.itemList || []).map((item) => (
                            <tr key={item.itemNo} className="hover:bg-sky-50/50">
                              <td className="px-2.5 py-1.5 border-r border-slate-200 font-semibold text-slate-900">
                                {item.productName}
                              </td>
                              <td className="px-2.5 py-1.5 border-r border-slate-200 text-slate-700">
                                {item.productDesc}
                              </td>
                              <td className="px-2.5 py-1.5 border-r border-slate-200 text-center font-mono text-slate-900">
                                {item.hsnCode > 0 ? item.hsnCode : '—'}
                              </td>
                              <td className="px-2.5 py-1.5 border-r border-slate-200 text-right font-mono text-slate-900">
                                {Number(item.quantity || 0).toFixed(2)}
                              </td>
                              <td className="px-2.5 py-1.5 border-r border-slate-200 text-center font-mono text-slate-800">
                                {item.qtyUnit}
                              </td>
                              <td className="px-2.5 py-1.5 border-r border-slate-200 text-right font-mono font-semibold text-slate-950">
                                {Number(item.taxableAmount || 0).toFixed(2)}
                              </td>
                              <td className="px-2.5 py-1.5 border-r border-slate-200 text-center font-mono text-slate-800">
                                {Number(item.cgstRate || 0)} + {Number(item.sgstRate || 0)}
                              </td>
                              <td className="px-2.5 py-1.5 text-center font-mono text-slate-800">
                                {Number(item.igstRate || 0)}
                              </td>
                            </tr>
                          ))}
                          {(!activeDocPayload || activeDocPayload.itemList.length === 0) && (
                            <tr>
                              <td colSpan={8} className="px-3 py-4 text-center text-slate-500">
                                Select an invoice in Step 1 to populate item details.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>

                    {/* Bottom Summary Strip */}
                    <div className="bg-slate-50 border-t border-slate-300 px-3 py-2 grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                      <div className="bg-white border border-slate-200 rounded px-2 py-1">
                        <span className="block text-[9.5px] font-bold uppercase text-slate-500">Total Taxable Amount</span>
                        <span className="font-mono font-bold text-slate-950">
                          {formatCurrency(activeDocPayload?.totalValue || 0, currency)}
                        </span>
                      </div>
                      <div className="bg-white border border-slate-200 rounded px-2 py-1">
                        <span className="block text-[9.5px] font-bold uppercase text-slate-500">CGST Amount</span>
                        <span className="font-mono font-bold text-slate-950">
                          {formatCurrency(activeDocPayload?.cgstValue || 0, currency)}
                        </span>
                      </div>
                      <div className="bg-white border border-slate-200 rounded px-2 py-1">
                        <span className="block text-[9.5px] font-bold uppercase text-slate-500">SGST Amount</span>
                        <span className="font-mono font-bold text-slate-950">
                          {formatCurrency(activeDocPayload?.sgstValue || 0, currency)}
                        </span>
                      </div>
                      <div className="bg-white border border-slate-200 rounded px-2 py-1">
                        <span className="block text-[9.5px] font-bold uppercase text-slate-500">IGST Amount</span>
                        <span className="font-mono font-bold text-slate-950">
                          {formatCurrency(activeDocPayload?.igstValue || 0, currency)}
                        </span>
                      </div>
                      <div className="bg-[#e8f1fa] border border-[#0b4f8a]/30 rounded px-2 py-1 col-span-2 sm:col-span-1">
                        <span className="block text-[9.5px] font-bold uppercase text-[#0b4f8a]">Total Inv. Amount</span>
                        <span className="font-mono font-extrabold text-[#0b4f8a]">
                          {formatCurrency(activeDocPayload?.totInvValue || 0, currency)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Section 4: Transportation Details & PART-B */}
                  <div className="border border-slate-300 rounded overflow-hidden">
                    <div className="bg-[#e8f1fa] border-b border-slate-300 px-3 py-1.5 font-extrabold text-[#0b4f8a] text-[11px] uppercase tracking-wide flex flex-wrap items-center justify-between gap-2">
                      <span>Transportation Details</span>
                      <span className="text-[10px] font-semibold text-slate-700 normal-case">
                        Applied to all {selectedIds.length} selected consignment(s) · Rule 138(2) CGST
                      </span>
                    </div>

                    <div className="p-3 space-y-3 bg-white">
                      {/* Transporter ID, Transporter Name, Auto Distance */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Transporter ID</label>
                          <input
                            type="text"
                            value={transportConfig.transporterId || ''}
                            onChange={(e) => setTransportConfig(prev => ({
                              ...prev,
                              transporterId: e.target.value.toUpperCase()
                            }))}
                            placeholder="15-digit GSTIN / TRANSIN"
                            className="w-full bg-white border border-slate-300 rounded px-2.5 py-1.5 font-mono text-[11px] text-slate-900 focus:border-[#0b4f8a] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Transporter Name</label>
                          <input
                            type="text"
                            value={transportConfig.transporterName || ''}
                            onChange={(e) => setTransportConfig(prev => ({ ...prev, transporterName: e.target.value }))}
                            placeholder="Enter transporter name"
                            className="w-full bg-white border border-slate-300 rounded px-2.5 py-1.5 text-[11px] text-slate-900 focus:border-[#0b4f8a] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block font-bold text-slate-700 mb-1">
                            Auto Calculated PIN to PIN (in KM)
                          </label>
                          <div className="flex items-center gap-1.5">
                            <div className="flex-1 bg-emerald-50 border border-emerald-400 text-emerald-900 rounded px-2.5 py-1.5 font-mono font-extrabold text-[11px] truncate">
                              {effectiveAutoDistance} KM
                            </div>
                            <button
                              type="button"
                              onClick={handleRecalculateDistance}
                              title="Recalculate PIN-to-PIN Distance"
                              className="px-2 py-1.5 bg-[#e8f1fa] hover:bg-sky-100 border border-[#0b4f8a]/40 text-[#0b4f8a] rounded font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span className="hidden xl:inline">Recalc</span>
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block font-bold text-slate-700 mb-1">
                            Approximate Distance (in KM) <span className="text-rose-600">*</span>
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={4000}
                            value={isDistanceManual ? (transportConfig.distanceKm || '') : effectiveAutoDistance}
                            onChange={(e) => {
                              setIsDistanceManual(true);
                              setTransportConfig(prev => ({ ...prev, distanceKm: parseInt(e.target.value, 10) || 0 }));
                            }}
                            placeholder={String(effectiveAutoDistance || 100)}
                            className="w-full bg-white border border-slate-300 rounded px-2.5 py-1.5 font-mono font-bold text-[11px] text-slate-950 focus:border-[#0b4f8a] focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* Route info strip */}
                      <div className="bg-slate-50 border border-slate-200 rounded px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-700">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#0b4f8a] shrink-0" />
                          <span className="font-bold text-slate-900">{primaryLocation.distInfo.fromLabel}</span>
                          <ArrowRight className="w-3 h-3 text-slate-400" />
                          <span className="font-bold text-slate-900">{primaryLocation.distInfo.toLabel}</span>
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-300 text-emerald-800 font-mono font-bold text-[10px]">
                            {primaryLocation.distInfo.method.replace(/_/g, ' ')} (×1.28)
                          </span>
                          {!isDistanceManual && (
                            <span className="text-slate-500">(Auto-filled)</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={handleRecalculateDistance}
                          className="text-[#0b4f8a] hover:underline font-bold cursor-pointer"
                        >
                          Recalculate KM
                        </button>
                      </div>

                      {/* PART-B Sub-Box */}
                      <div className="border border-slate-300 rounded overflow-hidden">
                        <div className="bg-slate-100 border-b border-slate-300 px-3 py-1 font-extrabold text-slate-800 text-[10.5px] uppercase tracking-wider">
                          PART-B
                        </div>
                        <div className="p-3 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 items-start">
                          {/* Mode Radio Buttons */}
                          <div className="lg:col-span-2">
                            <label className="block font-bold text-slate-700 mb-1.5">
                              Mode <span className="text-rose-600">*</span>
                            </label>
                            <div className="flex flex-wrap items-center gap-4 pt-1">
                              {[
                                { val: '1', label: 'Road' },
                                { val: '2', label: 'Rail' },
                                { val: '3', label: 'Air' },
                                { val: '4', label: 'Ship' },
                              ].map((m) => (
                                <label key={m.val} className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-800">
                                  <input
                                    type="radio"
                                    name="nic-trans-mode"
                                    checked={transportConfig.transMode === m.val}
                                    onChange={() => setTransportConfig(prev => ({ ...prev, transMode: m.val as TransportDetailsConfig['transMode'] }))}
                                    className="accent-[#0b4f8a]"
                                  />
                                  <span>{m.label}</span>
                                </label>
                              ))}
                            </div>
                          </div>

                          {/* Vehicle Type Radio Buttons */}
                          <div className="lg:col-span-2">
                            <label className="block font-bold text-slate-700 mb-1.5">
                              Vehicle Type <span className="text-rose-600">*</span>
                            </label>
                            <div className="flex flex-wrap items-center gap-4 pt-1">
                              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-800">
                                <input
                                  type="radio"
                                  name="nic-veh-type"
                                  checked={(transportConfig.vehicleType || 'R') === 'R'}
                                  onChange={() => setTransportConfig(prev => ({ ...prev, vehicleType: 'R' }))}
                                  className="accent-[#0b4f8a]"
                                />
                                <span>Regular</span>
                              </label>
                              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-800">
                                <input
                                  type="radio"
                                  name="nic-veh-type"
                                  checked={transportConfig.vehicleType === 'O'}
                                  onChange={() => setTransportConfig(prev => ({ ...prev, vehicleType: 'O' }))}
                                  className="accent-[#0b4f8a]"
                                />
                                <span>Over Dimensional Cargo</span>
                              </label>
                            </div>
                          </div>

                          {/* Vehicle No. */}
                          <div>
                            <label className="block font-bold text-slate-700 mb-1">
                              Vehicle No. <span className="text-rose-600">*</span>
                            </label>
                            <input
                              type="text"
                              value={transportConfig.vehicleNo || ''}
                              onChange={(e) => setTransportConfig(prev => ({
                                ...prev,
                                vehicleNo: e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
                              }))}
                              placeholder={primaryLocation.fromStateCode > 0 ? `e.g. MP04AB1234` : 'No spaces'}
                              className="w-full bg-white border border-slate-300 rounded px-2.5 py-1.5 font-mono font-bold uppercase tracking-wider text-slate-950 focus:border-[#0b4f8a] focus:outline-none"
                            />
                          </div>

                          {/* Transporter Doc. No. */}
                          <div>
                            <label className="block font-bold text-slate-700 mb-1">
                              Transporter Doc. No.
                            </label>
                            <input
                              type="text"
                              value={transportConfig.transDocNo || ''}
                              onChange={(e) => setTransportConfig(prev => ({ ...prev, transDocNo: e.target.value }))}
                              placeholder="LR / RR / Airway Bill No."
                              className="w-full bg-white border border-slate-300 rounded px-2.5 py-1.5 font-mono text-slate-900 focus:border-[#0b4f8a] focus:outline-none"
                            />
                          </div>

                          {/* Transporter Doc. Date */}
                          <div className="md:col-span-2 lg:col-span-2">
                            <label className="block font-bold text-slate-700 mb-1">
                              Transporter Doc. Date
                            </label>
                            <input
                              type="date"
                              value={transportConfig.transDocDate || ''}
                              onChange={(e) => setTransportConfig(prev => ({ ...prev, transDocDate: e.target.value }))}
                              className="w-full sm:w-56 bg-white border border-slate-300 rounded px-2.5 py-1.5 text-slate-900 focus:border-[#0b4f8a] focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('selection')}
                  className="px-4 py-2 hv-elevated hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] border border-[var(--border-primary)] font-semibold text-xs rounded-xl transition cursor-pointer"
                >
                  {isHindi ? '← पिछला: इनवॉइस चयन' : '← Back: Invoices Selection'}
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRunSimulation}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-xs px-4 py-2.5 rounded-xl transition flex items-center gap-1.5 shadow cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'सीधे ई-वे बिल स्लिप देखें' : 'Preview Official A4 Slip'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('json')}
                    className="bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs px-5 py-2.5 rounded-xl transition flex items-center gap-1.5 shadow-lg shadow-indigo-600/20 cursor-pointer"
                  >
                    <span>{isHindi ? 'JSON प्रीव्यू एवं सत्यापन देखें' : 'Next: Preview JSON & Validate'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: JSON PREVIEW & SCHEMA VALIDATION */}
          {activeTab === 'json' && (
            <div className="space-y-4">
              {/* Validation Status Card */}
              <div className={`p-4 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                hasValidationErrors 
                  ? 'hv-pill-rose' 
                  : 'hv-pill-emerald'
              }`}>
                <div className="flex items-center gap-3">
                  {hasValidationErrors ? (
                    <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                  )}
                  <div>
                    <div className="font-bold text-sm">
                      {hasValidationErrors 
                        ? (isHindi ? 'NIC स्कीमा में कुछ त्रुटियां हैं' : 'Validation Issues Detected') 
                        : (isHindi ? 'NIC ई-वे बिल स्कीमा 100% सत्यापित!' : 'NIC e-Way Bill JSON Schema 100% Validated!')}
                    </div>
                    <div className="text-[11px] opacity-85 mt-0.5">
                      {selectedInvoices.length} {isHindi ? 'इनवॉइसों का JSON तैयार है' : 'invoice(s) ready for bulk portal upload'} (NIC Schema v1.0.0421)
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyJson}
                    className="hv-surface hover:bg-[var(--bg-hover)] text-[var(--text-primary)] font-bold px-3 py-1.5 rounded-xl border border-[var(--border-primary)] transition flex items-center gap-1.5 text-xs cursor-pointer"
                  >
                    {copiedJson ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedJson ? (isHindi ? 'कॉपी हो गया!' : 'Copied!') : (isHindi ? 'JSON कॉपी करें' : 'Copy JSON')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold px-4 py-1.5 rounded-xl shadow transition flex items-center gap-1.5 text-xs cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'JSON डाउनलोड करें (.json)' : 'Download JSON File'}</span>
                  </button>
                </div>
              </div>

              {/* Validation Issues List if any */}
              {validationIssues.length > 0 && (
                <div className="hv-surface border border-[var(--border-primary)] rounded-xl p-3 space-y-2">
                  <div className="text-[11px] font-bold text-[var(--text-primary)] flex items-center gap-1.5 uppercase">
                    <Info className="w-3.5 h-3.5 text-amber-500" />
                    <span>{isHindi ? 'स्कीमा सत्यापन चेतावनियाँ एवं फ़ील्ड रिपोर्ट:' : 'Schema Validation & Compliance Checklist:'}</span>
                  </div>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                    {validationIssues.map((issue, idx) => (
                      <div
                        key={idx}
                        className={`p-2 rounded-lg text-[11px] flex items-start gap-2 border ${
                          issue.severity === 'error'
                            ? 'hv-pill-rose'
                            : 'hv-pill-amber'
                        }`}
                      >
                        <span className="font-mono font-bold uppercase text-[9px] px-1.5 py-0.5 rounded hv-surface border border-[var(--border-subtle)] text-[var(--text-primary)]">
                          {issue.severity}
                        </span>
                        <span>{isHindi ? issue.messageHindi : issue.message}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Formatted JSON Viewer */}
              <div className="hv-elevated border border-[var(--border-primary)] rounded-xl overflow-hidden shadow-inner">
                <div className="hv-surface px-4 py-2 border-b border-[var(--border-primary)] flex items-center justify-between text-[11px]">
                  <div className="flex items-center gap-2 text-[var(--text-secondary)] font-mono">
                    <span className="text-emerald-500 font-bold">NIC_eWayBill_Bulk_Upload.json</span>
                    <span>({currentJsonPayload.billLists.length} bills, version {currentJsonPayload.version})</span>
                  </div>
                  <span className="text-[var(--text-muted)] font-mono text-[10px]">Formatted JSON</span>
                </div>
                <pre className="p-4 text-[11px] font-mono text-[var(--text-primary)] overflow-x-auto max-h-80 leading-relaxed selection:bg-emerald-600 selection:text-white">
                  {JSON.stringify(currentJsonPayload, null, 2)}
                </pre>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('transport')}
                  className="px-4 py-2 hv-elevated hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] border border-[var(--border-primary)] font-semibold text-xs rounded-xl transition cursor-pointer"
                >
                  {isHindi ? '← पिछला: परिवहन विवरण' : '← Back: Transport Details'}
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRunSimulation}
                    className="bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white hv-keep-white font-extrabold text-xs px-5 py-2.5 rounded-xl shadow-lg shadow-sky-600/20 transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    <span>{isHindi ? 'पोर्टल सिमुलेशन चलाएँ (Simulate e-Way Bill)' : 'Simulate NIC Portal Response'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: PORTAL SIMULATION & OFFICIAL E-WAY BILL SLIP */}
          {activeTab === 'simulation' && (
            <div className="space-y-5">
              {simulatedBills.length === 0 ? (
                <div className="p-8 text-center hv-elevated rounded-2xl border border-[var(--border-primary)] space-y-3">
                  <Truck className="w-10 h-10 text-[var(--text-muted)] mx-auto" />
                  <p className="text-sm font-semibold text-[var(--text-secondary)]">
                    {isHindi ? 'सिमुलेशन अभी नहीं चलाया गया है।' : 'Portal simulation has not been initiated yet.'}
                  </p>
                  <button
                    type="button"
                    onClick={handleRunSimulation}
                    className="bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs px-5 py-2.5 rounded-xl shadow transition cursor-pointer"
                  >
                    {isHindi ? 'पोर्टल सिमुलेशन शुरू करें' : 'Run Portal Simulation Now'}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Success Banner */}
                  <div className="hv-pill-emerald p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl hv-surface border border-emerald-500/40 flex items-center justify-center text-emerald-500">
                        <CheckCircle2 className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="font-bold text-sm">
                          {isHindi ? 'ई-वे बिल सफलतापूर्वक जनरेट हो गए (सिमुलेटेड)!' : 'e-Way Bills Generated Successfully (Simulated)!'}
                        </div>
                        <div className="text-[11px] opacity-85">
                          {simulatedBills.length} {isHindi ? 'ई-वे बिल नंबर आवंटित किए गए' : 'official e-Way Bill Numbers generated with 24-hr/200km validity'}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 no-print">
                      <button
                        type="button"
                        onClick={handleSaveEwbToInvoices}
                        className="bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs px-3.5 py-2 rounded-xl shadow transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{savedToInvoices ? (isHindi ? 'सेव हो गया!' : 'Saved to Invoices!') : (isHindi ? 'इनवॉइसों में ई-वे बिल नं. जोड़ें' : 'Save e-Way No. to Invoices')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowEwbPrintConfig(prev => !prev)}
                        className={`font-bold text-xs px-3 py-2 rounded-xl border transition flex items-center gap-1.5 cursor-pointer ${
                          showEwbPrintConfig
                            ? 'hv-pill-amber'
                            : 'hv-surface hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border-[var(--border-primary)]'
                        }`}
                      >
                        <span>{isHindi ? 'प्रिंट सेटिंग्स' : 'Print Config'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await exportElementToPdf('printable-eway-slip', {
                            filename: `EWayBill_Slips_${new Date().toISOString().split('T')[0]}`,
                            paperSize: ewbPrintConfig.defaultPaperSize === 'A5' ? 'A5' : ewbPrintConfig.defaultPaperSize === 'Letter' ? 'Letter' : 'A4',
                            orientation: ewbPrintConfig.printOrientation,
                            marginMode: ewbPrintConfig.printMargins,
                            scale: 2
                          });
                          if (!ok) {
                            console.error('Could not generate E-Way Bill PDF');
                          }
                        }}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-xs px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'PDF डाउनलोड' : 'Download PDF'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          printDomElement('printable-eway-slip', {
                            paperSize: 'A4',
                            orientation: 'portrait',
                            marginMode: 'compact',
                            title: 'e-Way Bill'
                          })
                        }
                        className="hv-surface hover:bg-[var(--bg-hover)] text-[var(--text-primary)] font-bold text-xs px-3.5 py-2 rounded-xl border border-[var(--border-primary)] transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5 text-amber-500" />
                        <span>{isHindi ? 'ई-वे बिल प्रिंट करें' : 'Print e-Way Bill'}</span>
                      </button>
                    </div>
                  </div>

                  {showEwbPrintConfig && (
                    <div className="rounded-xl overflow-hidden border border-[var(--border-primary)] no-print">
                      <PrintConfigPanel
                        config={ewbPrintConfig}
                        onChange={setEwbPrintConfig}
                        isHindi={isHindi}
                        docKind="eway"
                      />
                    </div>
                  )}

                  {/* Exact Official A4 NIC e-Way Bill Print & Preview Slips */}
                  <div id="printable-eway-slip" className="space-y-4">
                    {simulatedBills.map((sim, index) => {
                      const rawOfficialDigits = (officialEwbNos[sim.ewayBillNo] || '').replace(/\D/g, '').slice(0, 12);
                      const isOfficialEwb = rawOfficialDigits.length === 12;
                      const effectiveEwbNo = isOfficialEwb ? rawOfficialDigits : sim.ewayBillNo;
                      const effectiveFormattedEwbNo = formatEwbNumberSpaced(effectiveEwbNo);

                      let effectiveQrPayload = sim.qrPayload;
                      if (isOfficialEwb) {
                        try {
                          const parsed = JSON.parse(sim.qrPayload) as Record<string, unknown>;
                          parsed.ewbNo = effectiveEwbNo;
                          effectiveQrPayload = JSON.stringify(parsed);
                        } catch {
                          effectiveQrPayload = sim.qrPayload;
                        }
                      }

                      const dispatchPlace = [
                        sim.fromPlace,
                        sim.fromStateName
                          ? `${sim.fromStateName.toUpperCase()}${sim.fromPincode > 0 ? `-${sim.fromPincode}` : ''}`
                          : sim.fromPincode > 0
                          ? String(sim.fromPincode)
                          : '',
                      ]
                        .filter(Boolean)
                        .join(', ') || '—';

                      const deliveryPlace = [
                        sim.toPlace,
                        sim.toStateName
                          ? `${sim.toStateName.toUpperCase()}${sim.toPincode > 0 ? `-${sim.toPincode}` : ''}`
                          : sim.toPincode > 0
                          ? String(sim.toPincode)
                          : '',
                      ]
                        .filter(Boolean)
                        .join(', ') || '—';

                      const transporterLabel =
                        [sim.transporterId, sim.transporterName].filter(Boolean).join(' & ') || '-';

                      const vehDocLine = [
                        sim.vehicleNo || '',
                        sim.transDocNo || sim.transDocDate
                          ? `${sim.transDocNo ? sim.transDocNo : ''}${sim.transDocNo && sim.transDocDate ? ' & ' : ''}${sim.transDocDate || ''}`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' / ') || '-';

                      return (
                        <div key={sim.ewayBillNo} className="space-y-2">
                          {/* Official NIC E-Way Bill No. Input Bar (hidden on print) */}
                          <div className="no-print max-w-[794px] mx-auto hv-elevated border border-[var(--border-primary)] rounded-xl px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1 min-w-0">
                              <label className="text-[11px] font-bold text-[var(--text-primary)] whitespace-nowrap">
                                Official NIC E-Way Bill No. (12-digit from ewaybillgst.gov.in)
                              </label>
                              <input
                                type="text"
                                inputMode="numeric"
                                maxLength={12}
                                value={rawOfficialDigits}
                                onChange={(e) => {
                                  const digits = e.target.value.replace(/\D/g, '').slice(0, 12);
                                  setOfficialEwbNos(prev => ({ ...prev, [sim.ewayBillNo]: digits }));
                                }}
                                placeholder="e.g. 632131454919"
                                className="hv-input border rounded-lg px-2.5 py-1.5 font-mono font-bold text-xs tracking-wider w-full sm:w-48 focus:border-emerald-500 focus:outline-none"
                              />
                            </div>
                            {isOfficialEwb ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hv-pill-emerald border text-[10px] font-bold uppercase whitespace-nowrap shrink-0">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Official EWB Applied
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hv-pill-amber border text-[10px] font-bold uppercase whitespace-nowrap shrink-0">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                Simulation Preview ({rawOfficialDigits.length}/12)
                              </span>
                            )}
                          </div>

                          {/* White Bordered Single-Page A4 e-Way Bill Slip */}
                          <div
                            style={{
                              pageBreakAfter: index < simulatedBills.length - 1 ? 'always' : 'auto',
                              breakInside: 'avoid',
                            }}
                            className="bg-white text-black border border-slate-500 max-w-[794px] mx-auto p-4 sm:p-5 shadow-lg font-sans"
                          >
                            {/* Top Centered Title, Simulation Watermark (if not official), & QR Code */}
                            <div className="flex flex-col items-center justify-center pb-2.5">
                              <h4 className="text-lg font-bold text-black leading-tight mb-1">
                                e-Way Bill
                              </h4>
                              {!isOfficialEwb && (
                                <div className="mb-1.5 px-2.5 py-0.5 border border-amber-500 bg-amber-50 text-amber-900 font-bold text-[8.5px] uppercase tracking-wider text-center rounded-sm">
                                  [SIMULATION PREVIEW — UPLOAD NIC JSON ON EWAYBILLGST.GOV.IN FOR OFFICIAL EWB]
                                </div>
                              )}
                              <div className="p-0.5 bg-white">
                                <QRCodeSVG value={effectiveQrPayload} size={104} level="M" />
                              </div>
                            </div>

                            {/* Official Bordered A4 Table (compact single-page padding) */}
                            <table className="w-full border-collapse border border-slate-500 text-[10.5px] leading-tight text-black">
                              <tbody>
                                {/* Top Metadata Rows */}
                                <tr className="border-b border-slate-400">
                                  <td className="px-2 py-1 border-r border-slate-400 font-semibold w-[36%] whitespace-nowrap">
                                    E-Way Bill No:
                                  </td>
                                  <td className="px-2 py-1 font-mono font-bold text-[11.5px] tracking-wider">
                                    {effectiveFormattedEwbNo || effectiveEwbNo}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-400">
                                  <td className="px-2 py-1 border-r border-slate-400 font-semibold whitespace-nowrap">
                                    E-Way Bill Date:
                                  </td>
                                  <td className="px-2 py-1 font-mono">
                                    {sim.ewayBillDate}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-400">
                                  <td className="px-2 py-1 border-r border-slate-400 font-semibold whitespace-nowrap">
                                    Generated By:
                                  </td>
                                  <td className="px-2 py-1 font-medium break-words">
                                    {sim.generatedBy || '—'}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-400">
                                  <td className="px-2 py-1 border-r border-slate-400 font-semibold whitespace-nowrap">
                                    Valid From:
                                  </td>
                                  <td className="px-2 py-1 font-mono">
                                    {sim.validFrom}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-400">
                                  <td className="px-2 py-1 border-r border-slate-400 font-semibold whitespace-nowrap">
                                    Valid Until:
                                  </td>
                                  <td className="px-2 py-1 font-mono">
                                    {sim.validUntil}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-500">
                                  <td className="px-2 py-1 border-r border-slate-400 font-semibold whitespace-nowrap">
                                    Portal:
                                  </td>
                                  <td className="px-2 py-1 font-mono">
                                    {sim.portalNo || '1'}
                                  </td>
                                </tr>

                                {/* PART - A Header */}
                                <tr className="border-b border-slate-500 bg-slate-100">
                                  <td colSpan={2} className="px-2 py-1 font-bold text-[11px] uppercase tracking-wide text-black">
                                    PART - A
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-400">
                                  <td className="px-2 py-1 border-r border-slate-400 font-semibold whitespace-nowrap">
                                    GSTIN of Supplier
                                  </td>
                                  <td className="px-2 py-1 break-words">
                                    <span className="font-mono font-bold">{sim.fromGstin || '—'}</span>
                                    {sim.fromTrdName ? `, ${sim.fromTrdName}` : ''}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-400">
                                  <td className="px-2 py-1 border-r border-slate-400 font-semibold whitespace-nowrap">
                                    Place of Dispatch
                                  </td>
                                  <td className="px-2 py-1">
                                    {dispatchPlace}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-400">
                                  <td className="px-2 py-1 border-r border-slate-400 font-semibold whitespace-nowrap">
                                    GSTIN of Recipient
                                  </td>
                                  <td className="px-2 py-1 break-words">
                                    <span className="font-mono font-bold">{sim.toGstin || 'URP'}</span>
                                    {sim.toTrdName ? `, ${sim.toTrdName}` : ''}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-400">
                                  <td className="px-2 py-1 border-r border-slate-400 font-semibold whitespace-nowrap">
                                    Place of Delivery
                                  </td>
                                  <td className="px-2 py-1">
                                    {deliveryPlace}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-400">
                                  <td className="px-2 py-1 border-r border-slate-400 font-semibold whitespace-nowrap">
                                    Document No.
                                  </td>
                                  <td className="px-2 py-1 font-mono font-semibold">
                                    {sim.docNo}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-400">
                                  <td className="px-2 py-1 border-r border-slate-400 font-semibold whitespace-nowrap">
                                    Document Date
                                  </td>
                                  <td className="px-2 py-1 font-mono">
                                    {sim.docDate}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-400">
                                  <td className="px-2 py-1 border-r border-slate-400 font-semibold whitespace-nowrap">
                                    Transaction Type:
                                  </td>
                                  <td className="px-2 py-1 font-medium">
                                    {sim.transactionTypeLabel || 'Regular'}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-400">
                                  <td className="px-2 py-1 border-r border-slate-400 font-semibold whitespace-nowrap">
                                    Value of Goods
                                  </td>
                                  <td className="px-2 py-1 font-mono font-bold">
                                    {formatCurrency(sim.totInvValue, currency)}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-400">
                                  <td className="px-2 py-1 border-r border-slate-400 font-semibold whitespace-nowrap">
                                    HSN Code
                                  </td>
                                  <td className="px-2 py-1 break-words">
                                    {sim.hsnDisplay || sim.hsnCode}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-400">
                                  <td className="px-2 py-1 border-r border-slate-400 font-semibold whitespace-nowrap">
                                    Reason for Transportation
                                  </td>
                                  <td className="px-2 py-1">
                                    {sim.reasonForTransport}
                                  </td>
                                </tr>
                                <tr className="border-b border-slate-500">
                                  <td className="px-2 py-1 border-r border-slate-400 font-semibold whitespace-nowrap">
                                    Transporter
                                  </td>
                                  <td className="px-2 py-1 break-words">
                                    {transporterLabel}
                                  </td>
                                </tr>
                              </tbody>
                            </table>

                            {/* PART - B Header & 8-Column Table (no mid-word wrapping on Mode / Portal / headers) */}
                            <div className="mt-2 border border-slate-500 overflow-x-auto print:overflow-visible">
                              <div className="bg-slate-100 border-b border-slate-500 px-2 py-1 font-bold text-[11px] uppercase tracking-wide text-black">
                                PART - B
                              </div>
                              <table className="w-full border-collapse text-left text-[9.5px] leading-tight text-black">
                                <thead className="bg-slate-50 border-b border-slate-400 font-bold">
                                  <tr>
                                    <th className="px-1.5 py-1 border-r border-slate-400 whitespace-nowrap">Mode</th>
                                    <th className="px-1.5 py-1 border-r border-slate-400 whitespace-nowrap">Vehicle / Trans Doc No &amp; Dt.</th>
                                    <th className="px-1.5 py-1 border-r border-slate-400 whitespace-nowrap">From</th>
                                    <th className="px-1.5 py-1 border-r border-slate-400 whitespace-nowrap">Entered Date</th>
                                    <th className="px-1.5 py-1 border-r border-slate-400 whitespace-nowrap">Entered By</th>
                                    <th className="px-1.5 py-1 border-r border-slate-400 whitespace-nowrap">CEWB No. (If any)</th>
                                    <th className="px-1.5 py-1 border-r border-slate-400 whitespace-nowrap">Multi Veh.Info (If any)</th>
                                    <th className="px-1.5 py-1 text-center whitespace-nowrap">Portal</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  <tr>
                                    <td className="px-1.5 py-1.5 border-r border-slate-400 font-medium whitespace-nowrap">{sim.transModeLabel}</td>
                                    <td className="px-1.5 py-1.5 border-r border-slate-400 font-mono font-semibold break-words">{vehDocLine}</td>
                                    <td className="px-1.5 py-1.5 border-r border-slate-400 whitespace-nowrap">{sim.fromPlace || sim.fromStateName || '—'}</td>
                                    <td className="px-1.5 py-1.5 border-r border-slate-400 font-mono whitespace-nowrap">{sim.enteredDate}</td>
                                    <td className="px-1.5 py-1.5 border-r border-slate-400 font-mono break-all">{sim.enteredBy || '—'}</td>
                                    <td className="px-1.5 py-1.5 border-r border-slate-400 font-mono text-center whitespace-nowrap">{sim.cewbNo || '-'}</td>
                                    <td className="px-1.5 py-1.5 border-r border-slate-400 font-mono text-center whitespace-nowrap">{sim.multiVehInfo || '-'}</td>
                                    <td className="px-1.5 py-1.5 font-mono text-center whitespace-nowrap">{sim.portalNo || '1'}</td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>

                            {/* Bottom Centered 1D Barcode & Official Note */}
                            <div className="pt-3 pb-0.5 flex flex-col items-center justify-center text-center">
                              <div className="w-[240px] max-w-full">
                                <BarcodeSvg value={effectiveEwbNo} height={36} showText={false} darkText={true} />
                              </div>
                              <div className="font-mono font-bold text-[11px] tracking-[0.18em] text-black mt-0.5">
                                {effectiveEwbNo}
                              </div>
                              <p className="text-[9.5px] text-slate-800 mt-2.5 pt-1.5 border-t border-slate-300 w-full text-left">
                                <span className="font-bold">Note*:</span> If any discrepancy in information please try after sometimes
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Bottom Buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 no-print">
                    <button
                      type="button"
                      onClick={() => setActiveTab('json')}
                      className="px-4 py-2 hv-elevated hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] border border-[var(--border-primary)] font-semibold text-xs rounded-xl transition cursor-pointer"
                    >
                      {isHindi ? '← पिछला: JSON देखें' : '← Back to JSON'}
                    </button>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          printDomElement('printable-eway-slip', {
                            paperSize: 'A4',
                            orientation: 'portrait',
                            marginMode: 'compact',
                            title: 'e-Way Bill'
                          })
                        }
                        className="hv-surface hover:bg-[var(--bg-hover)] text-[var(--text-primary)] font-bold text-xs px-4 py-2.5 rounded-xl border border-[var(--border-primary)] transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <Printer className="w-4 h-4 text-amber-500" />
                        <span>{isHindi ? 'ई-वे बिल प्रिंट करें' : 'Print e-Way Bill'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleDownloadJson}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold text-xs px-5 py-2.5 rounded-xl shadow transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        <span>{isHindi ? 'NIC JSON डाउनलोड करें' : 'Download NIC JSON'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
