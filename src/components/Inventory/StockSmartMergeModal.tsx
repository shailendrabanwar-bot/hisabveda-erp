import React, { useState, useMemo } from 'react';
import { X, Sparkles, AlertTriangle, CheckCircle2, ArrowRight, Layers, ShieldAlert, Check } from 'lucide-react';
import { AppData, ItemMaster } from '../../types';
import { formatCurrency } from '../../utils/storage';
import { findStockSmartMergeClusters, StockMergeCluster, ExecuteStockMergePayload } from '../../utils/stockDeduplicator';

interface StockSmartMergeModalProps {
  isOpen: boolean;
  data: AppData;
  isHindi: boolean;
  onClose: () => void;
  onExecuteMerge: (payload: ExecuteStockMergePayload) => void;
}

export const StockSmartMergeModal: React.FC<StockSmartMergeModalProps> = ({
  isOpen,
  data,
  isHindi,
  onClose,
  onExecuteMerge,
}) => {
  const currency = data.company.currency;
  const clusters = useMemo(() => findStockSmartMergeClusters(data), [data]);

  const [selectedPrimaryIds, setSelectedPrimaryIds] = useState<Record<string, string>>({});
  const [selectedDuplicates, setSelectedDuplicates] = useState<Record<string, Record<string, boolean>>>({});
  const [notice, setNotice] = useState<string | null>(null);

  React.useEffect(() => {
    const pMap: Record<string, string> = {};
    const dMap: Record<string, Record<string, boolean>> = {};
    clusters.forEach(c => {
      pMap[c.id] = c.primaryItem.id;
      const dupSub: Record<string, boolean> = {};
      c.duplicateItems.forEach(d => {
        dupSub[d.id] = true;
      });
      dMap[c.id] = dupSub;
    });
    setSelectedPrimaryIds(pMap);
    setSelectedDuplicates(dMap);
  }, [clusters]);

  if (!isOpen) return null;

  const handlePrimaryChange = (clusterId: string, itemId: string) => {
    setSelectedPrimaryIds(prev => ({ ...prev, [clusterId]: itemId }));
  };

  const handleToggleDuplicate = (clusterId: string, itemId: string) => {
    setSelectedDuplicates(prev => {
      const clusterDupes = prev[clusterId] || {};
      return {
        ...prev,
        [clusterId]: {
          ...clusterDupes,
          [itemId]: !clusterDupes[itemId],
        },
      };
    });
  };

  const handleMergeCluster = (cluster: StockMergeCluster) => {
    const primaryId = selectedPrimaryIds[cluster.id] || cluster.primaryItem.id;
    const dupMap = selectedDuplicates[cluster.id] || {};
    const dupsToMerge = cluster.duplicateItems.filter(d => dupMap[d.id] && d.id !== primaryId);

    if (dupsToMerge.length === 0) {
      setNotice(isHindi ? 'कृपया कम से कम एक डुप्लीकेट आइटम चुनें।' : 'Please select at least one duplicate item to merge.');
      return;
    }

    onExecuteMerge({
      primaryItemId: primaryId,
      duplicateItemIds: dupsToMerge.map(d => d.id),
    });
    setNotice(isHindi ? 'सफलतापूर्वक मर्ज किया गया!' : 'Successfully merged selected stock items!');
    setTimeout(() => {
      setNotice(null);
    }, 2500);
  };

  const handleMergeAllSafe = () => {
    for (const cluster of clusters) {
      const primaryId = selectedPrimaryIds[cluster.id] || cluster.primaryItem.id;
      const dupMap = selectedDuplicates[cluster.id] || {};
      const dupsToMerge = cluster.duplicateItems.filter(d => dupMap[d.id] && d.id !== primaryId);
      if (dupsToMerge.length > 0) {
        onExecuteMerge({
          primaryItemId: primaryId,
          duplicateItemIds: dupsToMerge.map(d => d.id),
        });
      }
    }
    setNotice(isHindi ? 'सभी सुरक्षित मैच सफलतापूर्वक मर्ज कर दिए गए!' : 'All safe matches successfully merged!');
    setTimeout(() => {
      setNotice(null);
      onClose();
    }, 2000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto animate-fade-in">
      <div className="hv-elevated w-full max-w-5xl bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-3xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--border-primary)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-500">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[var(--text-primary)]">
                {isHindi ? 'AI स्टॉक स्मार्ट मर्ज (Stock Item Deduplication)' : 'AI Stock Smart Merge & Deduplication'}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {isHindi
                  ? 'अग्निशमन एवं हार्डवेयर डोमेन यूनिट/आयाम equivalences और स्पेलिंग वेरिएंट्स के आधार पर डुप्लीकेट पहचानें।'
                  : 'Automatically recognize dimension/unit equivalences (inch/mm/NB) and spelling variants to clean up stock items.'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[var(--bg-canvas)] hover:bg-[var(--hover-surface)] flex items-center justify-center text-[var(--text-secondary)] transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {notice && (
            <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {clusters.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-[var(--text-primary)]">
                {isHindi ? 'कोई डुप्लीकेट स्टॉक आइटम नहीं मिला!' : 'No duplicate stock items detected!'}
              </p>
              <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                {isHindi
                  ? 'आपकी इन्वेंट्री पूरी तरह साफ है। सभी आइटम अद्वितीय (unique) हैं।'
                  : 'Your inventory catalog is clean and fully normalized. All item names and dimensions are distinct.'}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                  {isHindi ? `सुझाए गए क्लस्टर (${clusters.length})` : `Detected Duplicate Clusters (${clusters.length})`}
                </div>
                <button
                  type="button"
                  onClick={handleMergeAllSafe}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold px-4 py-2 rounded-xl text-xs shadow-md transition cursor-pointer flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'सभी सुरक्षित मैच मर्ज करें (Merge All Safe)' : 'Merge All Safe Matches'}</span>
                </button>
              </div>

              {clusters.map((cluster) => {
                const primaryId = selectedPrimaryIds[cluster.id] || cluster.primaryItem.id;
                const allClusterItems = [cluster.primaryItem, ...cluster.duplicateItems];
                const primaryItemObj = allClusterItems.find(i => i.id === primaryId) || cluster.primaryItem;
                const dupMap = selectedDuplicates[cluster.id] || {};
                const activeDups = cluster.duplicateItems.filter(d => dupMap[d.id] && d.id !== primaryId);

                let netQty = Number(primaryItemObj.currentStock || 0);
                let netVal = Number(primaryItemObj.currentStock || 0) * (Number(primaryItemObj.purchasePrice) || 0);
                activeDups.forEach(d => {
                  netQty += Number(d.currentStock || 0);
                  netVal += Number(d.currentStock || 0) * (Number(d.purchasePrice) || 0);
                });

                return (
                  <div
                    key={cluster.id}
                    className="hv-surface border border-[var(--border-primary)] rounded-2xl p-5 shadow-lg space-y-4 relative overflow-hidden"
                  >
                    {cluster.hasNegativeStock && (
                      <div className="absolute top-0 right-0 bg-rose-500 text-white hv-keep-white text-[10px] font-black px-3 py-1 rounded-bl-xl uppercase tracking-wider flex items-center gap-1">
                        <ShieldAlert className="w-3 h-3" />
                        <span>{isHindi ? 'नेगेटिव स्टॉक सुधार प्राथमिकता' : 'Resolves Negative Stock'}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-indigo-500/15 text-indigo-500 border border-indigo-500/30">
                          {cluster.reason}
                        </span>
                        {cluster.gstRateMismatch && (
                          <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-500 border border-amber-500/30 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            <span>{isHindi ? 'GST दर भिन्नता (GST Rate Mismatch)' : 'GST Rate Mismatch'}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Primary Item Selector */}
                      <div className="space-y-2 bg-[var(--bg-canvas)] p-4 rounded-xl border border-[var(--border-subtle)]">
                        <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">
                          {isHindi ? 'प्राइमरी आइटम (जो सुरक्षित रखा जाएगा):' : 'Primary Item (Retained):'}
                        </label>
                        <select
                          value={primaryId}
                          onChange={(e) => handlePrimaryChange(cluster.id, e.target.value)}
                          className="w-full bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-primary)] rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-indigo-500"
                        >
                          {allClusterItems.map(item => (
                            <option key={item.id} value={item.id}>
                              {item.name} ({item.code || 'No Code'}) — Qty: {item.currentStock || 0} {item.unit || 'PCS'}
                            </option>
                          ))}
                        </select>
                        <div className="text-[11px] text-[var(--text-muted)] flex items-center justify-between pt-1 font-mono">
                          <span>Cost: {formatCurrency(Number(primaryItemObj.purchasePrice || 0), currency)}</span>
                          <span>Stock: {primaryItemObj.currentStock || 0} {primaryItemObj.unit || 'PCS'}</span>
                          <span>GST: {primaryItemObj.taxRate || 0}%</span>
                        </div>
                      </div>

                      {/* Duplicate Items Checkboxes */}
                      <div className="space-y-2 bg-[var(--bg-canvas)] p-4 rounded-xl border border-[var(--border-subtle)]">
                        <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">
                          {isHindi ? 'मर्ज किए जाने वाले डुप्लीकेट आइटम:' : 'Duplicate Items to Merge into Primary:'}
                        </label>
                        <div className="space-y-1.5 max-h-32 overflow-y-auto">
                          {cluster.duplicateItems.map(dup => {
                            const isChecked = Boolean(dupMap[dup.id]);
                            return (
                              <label
                                key={dup.id}
                                className={`flex items-center justify-between p-2 rounded-lg border text-xs cursor-pointer transition ${
                                  isChecked
                                    ? 'bg-indigo-500/10 border-indigo-500/40 text-[var(--text-primary)] font-bold'
                                    : 'bg-[var(--bg-surface)] border-[var(--border-primary)] text-[var(--text-muted)]'
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => handleToggleDuplicate(cluster.id, dup.id)}
                                    className="rounded border-[var(--border-primary)] text-indigo-600 focus:ring-indigo-500"
                                  />
                                  <span className="truncate max-w-[200px]">{dup.name}</span>
                                </div>
                                <div className="font-mono text-[11px]">
                                  {dup.currentStock || 0} {dup.unit || 'PCS'} | GST {dup.taxRate || 0}%
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Post-Merge Preview & Action Footer */}
                    <div className="pt-3 border-t border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-4 text-[var(--text-secondary)]">
                        <div>
                          <span className="text-[var(--text-muted)]">{isHindi ? 'पोस्ट-मर्ज नेट मात्रा:' : 'Post-Merge Net Qty:'}</span>{' '}
                          <span className="font-mono font-black text-[var(--text-primary)]">
                            {netQty.toFixed(2)} {primaryItemObj.unit || 'PCS'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[var(--text-muted)]">{isHindi ? 'अनुमानित मूल्य:' : 'Est. Value:'}</span>{' '}
                          <span className="font-mono font-black text-emerald-500">
                            {formatCurrency(netVal, currency)}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleMergeCluster(cluster)}
                        disabled={activeDups.length === 0}
                        className={`font-extrabold px-4 py-2 rounded-xl text-xs transition flex items-center gap-1.5 shadow ${
                          activeDups.length > 0
                            ? 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white hv-keep-white cursor-pointer'
                            : 'bg-[var(--bg-canvas)] text-[var(--text-muted)] border border-[var(--border-primary)] cursor-not-allowed opacity-60'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{isHindi ? `चयनित ${activeDups.length} मर्ज करें` : `Merge Selected (${activeDups.length})`}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[var(--border-primary)] flex items-center justify-end bg-[var(--bg-canvas)] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-primary)] font-bold px-5 py-2.5 rounded-xl text-xs transition cursor-pointer"
          >
            {isHindi ? 'बंद करें' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
