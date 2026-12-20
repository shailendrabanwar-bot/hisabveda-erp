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
  resolveInvoiceLocations
} from '../../utils/ewayBill';
import { INDIAN_STATE_CODES } from '../../utils/gstin';
import { AppConfiguration, loadAppConfig } from '../../utils/appConfig';
import { printDomElement } from '../../utils/printReport';
import { exportElementToPdf } from '../../utils/pdfExport';
import { PrintConfigPanel } from '../Common/PrintConfigPanel';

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
  
  // Available eligible invoices (Non-cancelled outward sales invoices)
  const availableInvoices = useMemo(() => {
    return data.invoices.filter(i => i.status !== 'CANCELLED');
  }, [data.invoices]);

  // Selected invoices state
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    if (initialSelectedInvoiceIds.length > 0) {
      return initialSelectedInvoiceIds;
    }
    // Default select invoices > 50,000 threshold or the first 3
    const overFifty = availableInvoices.filter(i => i.grandTotal >= 50000).map(i => i.id);
    return overFifty.length > 0 ? overFifty : availableInvoices.slice(0, 3).map(i => i.id);
  });

  // Filter & Search in selection table
  const [tableSearch, setTableSearch] = useState('');
  const [tableFilter, setTableFilter] = useState<'ALL' | 'OVER_50K' | 'INTERSTATE' | 'SELECTED'>('ALL');

  // Active Tab: 'selection' | 'transport' | 'json' | 'simulation'
  const [activeTab, setActiveTab] = useState<'selection' | 'transport' | 'json' | 'simulation'>('selection');

  // Global Transport Details Config (Part-B)
  const [transportConfig, setTransportConfig] = useState<TransportDetailsConfig>({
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

  // Simulation Results
  const [simulatedBills, setSimulatedBills] = useState<SimulatedEWayBillResult[]>([]);
  const [copiedJson, setCopiedJson] = useState(false);
  const [savedToInvoices, setSavedToInvoices] = useState(false);
  const [ewbPrintConfig, setEwbPrintConfig] = useState<AppConfiguration>(() => loadAppConfig());
  const [showEwbPrintConfig, setShowEwbPrintConfig] = useState(false);

  // Track whether user manually overrode distance
  const [isDistanceManual, setIsDistanceManual] = useState(false);

  // Selected Invoices Objects
  const selectedInvoices = useMemo(() => {
    return availableInvoices.filter(i => selectedIds.includes(i.id));
  }, [availableInvoices, selectedIds]);

  // Primary selected invoice location & PIN-to-PIN auto distance
  const primaryLocation = useMemo(() => {
    return resolveInvoiceLocations(selectedInvoices[0], data.company);
  }, [selectedInvoices, data.company]);

  const effectiveAutoDistance = primaryLocation.distInfo.distanceKm;

  const handleRecalculateDistance = () => {
    setIsDistanceManual(false);
    setTransportConfig(prev => ({ ...prev, distanceKm: effectiveAutoDistance }));
  };

  // Combined configurations for each selected invoice
  const combinedConfigs = useMemo(() => {
    const map: Record<string, Partial<TransportDetailsConfig>> = {};
    selectedInvoices.forEach(inv => {
      const invLoc = resolveInvoiceLocations(inv, data.company);
      const distToUse =
        isDistanceManual && transportConfig.distanceKm && transportConfig.distanceKm > 0
          ? transportConfig.distanceKm
          : invLoc.distInfo.distanceKm;

      map[inv.id] = {
        ...transportConfig,
        distanceKm: distToUse,
        ...(customConfigs[inv.id] || {})
      };
    });
    return map;
  }, [selectedInvoices, transportConfig, customConfigs, data.company, isDistanceManual]);

  // Generate Current JSON Payload
  const currentJsonPayload: EWayBillBulkJsonPayload = useMemo(() => {
    return generateBulkEWayBillJson(selectedInvoices, data.company, combinedConfigs);
  }, [selectedInvoices, data.company, combinedConfigs]);

  // Validation Issues
  const validationIssues = useMemo(() => {
    return validateInvoicesForEWayBill(selectedInvoices, data.company, combinedConfigs);
  }, [selectedInvoices, data.company, combinedConfigs]);

  const hasValidationErrors = validationIssues.some(i => i.severity === 'error');

  // Handle invoice toggle
  const toggleInvoiceSelect = (id: string) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    if (selectedIds.length === availableInvoices.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(availableInvoices.map(i => i.id));
    }
  };

  const handleSelectOver50k = () => {
    const overFifty = availableInvoices.filter(i => i.grandTotal >= 50000).map(i => i.id);
    setSelectedIds(overFifty);
  };

  // Filtered invoices for the selection table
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
      if (tableFilter === 'OVER_50K') return inv.grandTotal >= 50000;
      if (tableFilter === 'INTERSTATE') return inv.isInterState;
      if (tableFilter === 'SELECTED') return selectedIds.includes(inv.id);
      return true;
    });
  }, [availableInvoices, tableSearch, tableFilter, selectedIds]);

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

  // Save generated e-Way bill numbers back to invoices
  const handleSaveEwbToInvoices = () => {
    if (!onUpdateInvoiceEwbNumber) return;
    simulatedBills.forEach(sim => {
      const matchInv = selectedInvoices.find(i => i.invoiceNumber === sim.docNo);
      if (matchInv) {
        onUpdateInvoiceEwbNumber(matchInv.id, sim.ewayBillNo, sim.ewayBillDate);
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
            <span>{isHindi ? '2. परिवहन विवरण (Part-B)' : '2. Transport Details'}</span>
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

              {/* Table Controls */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 hv-elevated p-3 rounded-xl border border-[var(--border-subtle)]">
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

                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1 hv-surface p-1 rounded-lg border border-[var(--border-primary)] text-[11px]">
                    <button
                      type="button"
                      onClick={() => setTableFilter('ALL')}
                      className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${tableFilter === 'ALL' ? 'bg-indigo-600 text-white hv-keep-white' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}
                    >
                      {isHindi ? 'सभी' : 'All'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTableFilter('OVER_50K')}
                      className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${tableFilter === 'OVER_50K' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-amber-500 hover:text-amber-600'}`}
                    >
                      &gt; ₹50,000 ({totalMandatoryCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTableFilter('INTERSTATE')}
                      className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${tableFilter === 'INTERSTATE' ? 'bg-indigo-600 text-white hv-keep-white' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}
                    >
                      {isHindi ? 'इंटर-स्टेट (IGST)' : 'Inter-State'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTableFilter('SELECTED')}
                      className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${tableFilter === 'SELECTED' ? 'bg-indigo-600 text-white hv-keep-white' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}
                    >
                      {isHindi ? 'चयनित' : 'Selected'} ({selectedIds.length})
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleSelectOver50k}
                    className="text-[11px] hv-pill-amber border px-2.5 py-1 rounded-lg font-bold transition cursor-pointer hover:opacity-90"
                  >
                    {isHindi ? '⚡ केवल > ₹50k चुनें' : '⚡ Select All > ₹50k'}
                  </button>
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
                            onChange={handleSelectAll}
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
                                <div className="font-bold text-[var(--text-primary)] font-mono">{inv.invoiceNumber}</div>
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

          {/* TAB 2: TRANSPORTATION & LOGISTICS DETAILS (PART-B) */}
          {activeTab === 'transport' && (
            <div className="space-y-4">
              <div className="hv-pill-amber p-4 rounded-xl border space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold flex items-center gap-2">
                    <Truck className="w-4 h-4 text-amber-500" />
                    <span>{isHindi ? 'भाग-बी: परिवहन एवं लॉजिस्टिक्स विवरण (Part-B Transport Details)' : 'Part-B: Transporter & Vehicle Configuration'}</span>
                  </h4>
                  <span className="text-[10px] hv-pill-amber font-bold px-2 py-0.5 rounded border">
                    Rule 138(2) CGST
                  </span>
                </div>
                <p className="text-[var(--text-secondary)] text-[11px] leading-relaxed">
                  {isHindi 
                    ? 'नीचे दिया गया ट्रांसपोर्ट विवरण सभी चयनित ' + selectedIds.length + ' इनवॉइसों पर स्वतः लागू होगा। आप आवश्यकतानुसार वाहन नंबर या ट्रांसपोर्टर बदल सकते हैं।'
                    : 'The transport configuration below will be applied to all ' + selectedIds.length + ' selected consignment(s). Formatted to NIC JSON specifications.'}
                </p>
              </div>

              {/* Form Grid */}
              <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Mode of Transport */}
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'परिवहन का माध्यम (Transport Mode) *' : 'Mode of Transport *'}
                    </label>
                    <select
                      value={transportConfig.transMode}
                      onChange={(e) => setTransportConfig(prev => ({ ...prev, transMode: e.target.value as any }))}
                      className="w-full hv-input border rounded-xl px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="1">1 - Road (सड़क मार्ग)</option>
                      <option value="2">2 - Rail (रेलवे)</option>
                      <option value="3">3 - Air (हवाई मार्ग)</option>
                      <option value="4">4 - Ship (समुद्री / पोत मार्ग)</option>
                    </select>
                  </div>

                  {/* Vehicle Number */}
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-xs font-semibold text-[var(--text-secondary)]">
                        {isHindi ? 'वाहन नंबर (Vehicle Number) *' : 'Vehicle Number *'}
                      </label>
                      <span className="text-[10px] text-[var(--text-muted)] font-mono">No spaces</span>
                    </div>
                    <input
                      type="text"
                      value={transportConfig.vehicleNo || ''}
                      onChange={(e) => setTransportConfig(prev => ({ 
                        ...prev, 
                        vehicleNo: e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() 
                      }))}
                      placeholder={primaryLocation.fromStateCode > 0 ? `e.g. ST${String(primaryLocation.fromStateCode).padStart(2, '0')}AB1234` : 'e.g. MP04AB1234'}
                      className="w-full hv-input border rounded-xl px-3 py-2 font-mono uppercase tracking-wider text-xs focus:border-amber-500 focus:outline-none font-bold"
                    />
                  </div>

                  {/* Vehicle Type */}
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'वाहन प्रकार (Vehicle Type) *' : 'Vehicle Type *'}
                    </label>
                    <select
                      value={transportConfig.vehicleType}
                      onChange={(e) => setTransportConfig(prev => ({ ...prev, vehicleType: e.target.value as any }))}
                      className="w-full hv-input border rounded-xl px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="R">Regular (सामान्य कार्गो - 200 km/day)</option>
                      <option value="O">Over Dimensional Cargo (ODC - 20 km/day)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Transporter ID */}
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'ट्रांसपोर्टर आईडी / GSTIN' : 'Transporter ID / TRANSIN'}
                    </label>
                    <input
                      type="text"
                      value={transportConfig.transporterId || ''}
                      onChange={(e) => setTransportConfig(prev => ({ 
                        ...prev, 
                        transporterId: e.target.value.toUpperCase() 
                      }))}
                      placeholder="15-digit GSTIN / TRANSIN"
                      className="w-full hv-input border rounded-xl px-3 py-2 font-mono text-xs focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  {/* Transporter Name */}
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'ट्रांसपोर्टर का नाम' : 'Transporter Name'}
                    </label>
                    <input
                      type="text"
                      value={transportConfig.transporterName || ''}
                      onChange={(e) => setTransportConfig(prev => ({ ...prev, transporterName: e.target.value }))}
                      placeholder="Enter transporter name (optional)"
                      className="w-full hv-input border rounded-xl px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  {/* Transit Distance in KM */}
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-xs font-semibold text-[var(--text-secondary)]">
                        {isHindi ? 'दूरी (Distance in KM) *' : 'Approx Transit Distance (KM) *'}
                      </label>
                      <span className="text-[10px] text-[var(--text-muted)]">Max 4000 KM</span>
                    </div>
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
                      className="w-full hv-input border rounded-xl px-3 py-2 font-mono font-bold text-xs focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Auto PIN-to-PIN Distance Info Bar */}
                <div className="hv-surface p-3 rounded-xl border border-[var(--border-subtle)] flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <MapPin className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span className="font-bold text-[var(--text-primary)]">
                      {primaryLocation.distInfo.fromLabel}
                    </span>
                    <ArrowRight className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
                    <span className="font-bold text-[var(--text-primary)]">
                      {primaryLocation.distInfo.toLabel}
                    </span>
                    <span className="px-2 py-0.5 rounded hv-pill-emerald border font-mono font-bold text-[10px]">
                      {effectiveAutoDistance} KM · {primaryLocation.distInfo.method.replace(/_/g, ' ')} (×1.28)
                    </span>
                    {!isDistanceManual && (
                      <span className="text-[10px] text-[var(--text-muted)]">
                        {isHindi ? '(ऑटो गणना)' : '(Auto-calculated)'}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleRecalculateDistance}
                      className="px-2.5 py-1 hv-pill-indigo border rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer hover:opacity-90"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{isHindi ? 'दूरी पुनः गणना (Recalculate KM)' : 'Recalculate KM'}</span>
                    </button>
                    <a
                      href="https://ewaybillgst.gov.in"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 hv-elevated border border-[var(--border-primary)] text-[var(--text-primary)] rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 hover:opacity-90"
                    >
                      <ExternalLink className="w-3 h-3 text-indigo-500" />
                      <span>ewaybillgst.gov.in</span>
                    </a>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Transport Doc (LR / RR / Airway Bill No.) */}
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'ट्रांसपोर्ट डॉक / LR नंबर' : 'Trans Doc / Lorry Receipt (LR) No.'}
                    </label>
                    <input
                      type="text"
                      value={transportConfig.transDocNo || ''}
                      onChange={(e) => setTransportConfig(prev => ({ ...prev, transDocNo: e.target.value }))}
                      placeholder="LR-98842"
                      className="w-full hv-input border rounded-xl px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none font-mono"
                    />
                  </div>

                  {/* Trans Doc Date */}
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'LR / डॉक्युमेंट दिनांक' : 'LR Document Date'}
                    </label>
                    <input
                      type="date"
                      value={transportConfig.transDocDate || ''}
                      onChange={(e) => setTransportConfig(prev => ({ ...prev, transDocDate: e.target.value }))}
                      className="w-full hv-input border rounded-xl px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  {/* Sub-supply Type */}
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'सप्लाई उप-प्रकार (Sub-Supply Type)' : 'Sub-Supply Type'}
                    </label>
                    <select
                      value={transportConfig.subSupplyType}
                      onChange={(e) => setTransportConfig(prev => ({ ...prev, subSupplyType: e.target.value }))}
                      className="w-full hv-input border rounded-xl px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="1">1 - Supply (नियमित माल बिक्री)</option>
                      <option value="3">3 - Export (निर्यात)</option>
                      <option value="4">4 - Job Work (जॉब वर्क)</option>
                      <option value="5">5 - For Own Use (स्वयं के उपयोग हेतु)</option>
                      <option value="7">7 - Sales Return (बिक्री वापसी)</option>
                      <option value="8">8 - Others (अन्य)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('selection')}
                  className="px-4 py-2 hv-elevated hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] border border-[var(--border-primary)] font-semibold text-xs rounded-xl transition cursor-pointer"
                >
                  {isHindi ? '← पिछला: इनवॉइस चयन' : '← Back: Invoices Selection'}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('json')}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs px-5 py-2.5 rounded-xl transition flex items-center gap-1.5 shadow-lg shadow-indigo-600/20 cursor-pointer"
                >
                  <span>{isHindi ? 'JSON प्रीव्यू एवं सत्यापन देखें (Next: JSON)' : 'Next: Preview JSON & Validate'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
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
                            paperSize: ewbPrintConfig.defaultPaperSize === 'A5' ? 'A5' : 'A4',
                            orientation: ewbPrintConfig.printOrientation,
                            marginMode: ewbPrintConfig.printMargins,
                            title: 'GST e-Way Bill Slips'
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

                  {/* Authentic NIC E-Way Bill Form GST EWB-01 Print Slips */}
                  <div id="printable-eway-slip" className="space-y-5">
                    {simulatedBills.map((sim, index) => (
                      <div
                        key={sim.ewayBillNo}
                        className="bg-white text-slate-900 border-2 border-slate-800 rounded-xl p-4 sm:p-6 space-y-4 shadow-xl text-xs"
                      >
                        {/* Official NIC Header with Scannable QR Code */}
                        <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-800 pb-3">
                          <div className="space-y-1">
                            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-600">
                              Government of India · Goods &amp; Services Tax (Form GST EWB-01)
                            </div>
                            <h4 className="text-xl font-black tracking-wide text-slate-950">
                              E-WAY BILL SYSTEM
                            </h4>
                            <div className="inline-flex items-center gap-2 pt-0.5">
                              <span className="text-[11px] font-semibold text-slate-700">e-Way Bill No:</span>
                              <span className="font-mono font-black text-base tracking-wider text-slate-950">
                                {sim.ewayBillNo}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-400 text-emerald-800 text-[10px] font-bold uppercase">
                                {sim.status}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            <div className="text-right text-[10px] text-slate-600 hidden sm:block leading-snug">
                              <div className="font-bold text-slate-900">Scan to Verify EWB</div>
                              <div>Ref: {sim.docNo}</div>
                              <div className="font-mono">{sim.transDistance}</div>
                            </div>
                            <div className="p-1.5 bg-white border border-slate-800 rounded-md shrink-0">
                              <QRCodeSVG value={sim.qrPayload} size={76} level="M" />
                            </div>
                          </div>
                        </div>

                        {/* E-Way Bill Key Meta Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 border-b border-slate-300 pb-3 text-[11px]">
                          <div>
                            <span className="text-slate-500 font-semibold block text-[10px] uppercase">e-Way Bill Date</span>
                            <span className="font-mono font-bold text-slate-900">{sim.ewayBillDate}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 font-semibold block text-[10px] uppercase">Generated By</span>
                            <span className="font-semibold text-slate-900 break-words">{sim.generatedBy || '—'}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 font-semibold block text-[10px] uppercase">Approx Distance</span>
                            <span className="font-mono font-bold text-slate-900">{sim.transDistance}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 font-semibold block text-[10px] uppercase">Valid From</span>
                            <span className="font-mono font-semibold text-slate-900">{sim.validFrom}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 font-semibold block text-[10px] uppercase">Valid Until</span>
                            <span className="font-mono font-bold text-emerald-800">{sim.validUntil}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 font-semibold block text-[10px] uppercase">Doc #{index + 1}</span>
                            <span className="font-mono font-semibold text-slate-900">{sim.docType} · {sim.docNo} ({sim.docDate})</span>
                          </div>
                        </div>

                        {/* PART-A */}
                        <div className="space-y-2">
                          <div className="bg-slate-100 border border-slate-400 px-3 py-1 font-extrabold text-[11px] uppercase tracking-wider text-slate-900">
                            PART - A
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 border border-slate-300 divide-y md:divide-y-0 md:divide-x divide-slate-300 text-[11px]">
                            <div className="divide-y divide-slate-200">
                              <div className="grid grid-cols-5 px-3 py-1.5 gap-2">
                                <span className="col-span-2 text-slate-600 font-semibold">GSTIN of Supplier</span>
                                <span className="col-span-3 font-mono font-bold text-slate-950 break-all">
                                  {sim.fromGstin || '—'} {sim.fromTrdName ? `(${sim.fromTrdName})` : ''}
                                </span>
                              </div>
                              <div className="grid grid-cols-5 px-3 py-1.5 gap-2">
                                <span className="col-span-2 text-slate-600 font-semibold">Place of Dispatch</span>
                                <span className="col-span-3 text-slate-900">
                                  {[sim.fromPlace, sim.fromStateName, sim.fromPincode > 0 ? sim.fromPincode : ''].filter(Boolean).join(', ') || '—'}
                                </span>
                              </div>
                              <div className="grid grid-cols-5 px-3 py-1.5 gap-2">
                                <span className="col-span-2 text-slate-600 font-semibold">GSTIN of Recipient</span>
                                <span className="col-span-3 font-mono font-bold text-slate-950 break-all">
                                  {sim.toGstin} {sim.toTrdName ? `(${sim.toTrdName})` : ''}
                                </span>
                              </div>
                              <div className="grid grid-cols-5 px-3 py-1.5 gap-2">
                                <span className="col-span-2 text-slate-600 font-semibold">Place of Delivery</span>
                                <span className="col-span-3 text-slate-900">
                                  {[sim.toPlace, sim.toStateName, sim.toPincode > 0 ? sim.toPincode : ''].filter(Boolean).join(', ') || '—'}
                                </span>
                              </div>
                            </div>
                            <div className="divide-y divide-slate-200">
                              <div className="grid grid-cols-5 px-3 py-1.5 gap-2">
                                <span className="col-span-2 text-slate-600 font-semibold">Document No.</span>
                                <span className="col-span-3 font-mono font-bold text-slate-950">{sim.docNo}</span>
                              </div>
                              <div className="grid grid-cols-5 px-3 py-1.5 gap-2">
                                <span className="col-span-2 text-slate-600 font-semibold">Document Date</span>
                                <span className="col-span-3 font-mono text-slate-900">{sim.docDate}</span>
                              </div>
                              <div className="grid grid-cols-5 px-3 py-1.5 gap-2">
                                <span className="col-span-2 text-slate-600 font-semibold">Value of Goods</span>
                                <span className="col-span-3 font-mono font-extrabold text-slate-950">
                                  {formatCurrency(sim.totInvValue, currency)}
                                  <span className="block text-[9.5px] font-normal text-slate-600">
                                    Taxable: {formatCurrency(sim.taxableValue, currency)}
                                    {sim.igstValue > 0
                                      ? ` | IGST: ${formatCurrency(sim.igstValue, currency)}`
                                      : ` | CGST: ${formatCurrency(sim.cgstValue, currency)} | SGST: ${formatCurrency(sim.sgstValue, currency)}`}
                                  </span>
                                </span>
                              </div>
                              <div className="grid grid-cols-5 px-3 py-1.5 gap-2">
                                <span className="col-span-2 text-slate-600 font-semibold">HSN Code</span>
                                <span className="col-span-3 font-mono text-slate-900">{sim.hsnCode}</span>
                              </div>
                              <div className="grid grid-cols-5 px-3 py-1.5 gap-2">
                                <span className="col-span-2 text-slate-600 font-semibold">Reason for Transport</span>
                                <span className="col-span-3 font-semibold text-slate-900">{sim.reasonForTransport}</span>
                              </div>
                              <div className="grid grid-cols-5 px-3 py-1.5 gap-2">
                                <span className="col-span-2 text-slate-600 font-semibold">Transporter</span>
                                <span className="text-slate-900 col-span-3 break-words">
                                  {[sim.transporterId, sim.transporterName].filter(Boolean).join(' - ') || 'Self / Not Specified'}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* PART-B Table */}
                        <div className="space-y-2">
                          <div className="bg-slate-100 border border-slate-400 px-3 py-1 font-extrabold text-[11px] uppercase tracking-wider text-slate-900">
                            PART - B
                          </div>
                          <div className="overflow-x-auto border border-slate-300">
                            <table className="w-full text-left border-collapse text-[11px]">
                              <thead className="bg-slate-50 border-b border-slate-300 text-slate-700 font-bold">
                                <tr>
                                  <th className="px-2.5 py-1.5 border-r border-slate-300">Mode</th>
                                  <th className="px-2.5 py-1.5 border-r border-slate-300">Vehicle / Trans Doc No &amp; Dt.</th>
                                  <th className="px-2.5 py-1.5 border-r border-slate-300">From</th>
                                  <th className="px-2.5 py-1.5 border-r border-slate-300">Entered Date</th>
                                  <th className="px-2.5 py-1.5 border-r border-slate-300">Entered By</th>
                                  <th className="px-2.5 py-1.5">CEWB No. (If any)</th>
                                </tr>
                              </thead>
                              <tbody>
                                <tr>
                                  <td className="px-2.5 py-2 border-r border-slate-300 font-semibold">{sim.transModeLabel}</td>
                                  <td className="px-2.5 py-2 border-r border-slate-300 font-mono font-bold text-slate-950">
                                    {sim.vehicleNo || '—'}
                                    {(sim.transDocNo || sim.transDocDate) && (
                                      <span className="block text-[10px] font-normal text-slate-600">
                                        {sim.transDocNo ? `${sim.transDocNo}` : ''} {sim.transDocDate ? `& ${sim.transDocDate}` : ''}
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-2.5 py-2 border-r border-slate-300">{sim.fromPlace || sim.fromStateName || '—'}</td>
                                  <td className="px-2.5 py-2 border-r border-slate-300 font-mono text-[10px]">{sim.enteredDate}</td>
                                  <td className="px-2.5 py-2 border-r border-slate-300 font-mono text-[10px] break-all">{sim.enteredBy || '—'}</td>
                                  <td className="px-2.5 py-2 font-mono text-slate-500">—</td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        </div>

                        {/* Footer Note */}
                        <div className="text-[10px] text-slate-600 pt-1 border-t border-slate-300 flex flex-wrap items-center justify-between gap-2">
                          <span>Preview generated per Section 68 of CGST Act read with Rule 138. Upload JSON at https://ewaybillgst.gov.in for official EWB generation.</span>
                          <span className="font-mono font-semibold text-slate-800">NIC Schema v1.0.0421</span>
                        </div>
                      </div>
                    ))}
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
                            paperSize: ewbPrintConfig.defaultPaperSize === 'A5' ? 'A5' : 'A4',
                            orientation: ewbPrintConfig.printOrientation,
                            marginMode: ewbPrintConfig.printMargins,
                            title: 'NIC e-Way Bill Slip'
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
