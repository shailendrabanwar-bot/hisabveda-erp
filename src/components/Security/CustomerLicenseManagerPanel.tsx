import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Search,
  RefreshCw,
  Cpu,
  Smartphone,
  Building2,
  Mail,
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Trash2,
  Lock,
  User,
  Calendar,
} from 'lucide-react';
import { AdminCloudLicenseItem, listAllLicensesForAdmin, approveLicenseDeviceResetAsAdmin } from '../../utils/cloudSync';
import { DEVICE_MOBILE_LIMIT_EXCEEDED_MESSAGE } from '../../utils/license';

interface CustomerLicenseManagerPanelProps {
  isHindi?: boolean;
  onIssueLicenseForLead?: (prefill: { hwid?: string; ownerName?: string; whatsapp?: string }) => void;
}

export const CustomerLicenseManagerPanel: React.FC<CustomerLicenseManagerPanelProps> = ({
  isHindi = false,
  onIssueLicenseForLead,
}) => {
  const [licenses, setLicenses] = useState<AdminCloudLicenseItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [resetReason, setResetReason] = useState<string>('Official Device & Mobile Reset by Super Admin (Support Request)');
  const [clearMobile, setClearMobile] = useState<boolean>(true);
  const [actionStatus, setActionStatus] = useState<{ id: string; type: 'success' | 'error'; text: string } | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const loadLicenses = async () => {
    setLoading(true);
    try {
      const list = await listAllLicensesForAdmin();
      setLicenses(list);
    } catch {
      setLicenses([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLicenses();
  }, []);

  const filteredLicenses = licenses.filter((lic) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      lic.registeredOwner.toLowerCase().includes(q) ||
      lic.licenseSerial.toLowerCase().includes(q) ||
      (lic.ownerEmail || '').toLowerCase().includes(q) ||
      (lic.ownerPhone || '').includes(q) ||
      (lic.boundMobile || '').includes(q) ||
      lic.boundDevices.some((m) => m.toLowerCase().includes(q))
    );
  });

  const handleExecuteReset = async (lic: AdminCloudLicenseItem) => {
    if (!window.confirm(`Permanently reset device bindings & trigger old-device Kill Switch for "${lic.registeredOwner}" (${lic.licenseSerial})?`)) {
      return;
    }
    setProcessingId(lic.id);
    setActionStatus(null);
    try {
      await approveLicenseDeviceResetAsAdmin({
        licenseId: lic.id,
        resetReason,
        clearBoundMobile: clearMobile,
        adminIdentity: 'shailendrabanwar@gmail.com',
      });
      setActionStatus({
        id: lic.id,
        type: 'success',
        text: isHindi
          ? '✅ डिवाइस रिसेट सफल! पुराने सभी डिवाइस permanently revoked हो गए और license_version अपडेट हो गया।'
          : '✅ Device reset successful! All old bound devices permanently revoked and version incremented.',
      });
      void loadLicenses();
    } catch (err: any) {
      setActionStatus({
        id: lic.id,
        type: 'error',
        text: err?.message || 'Failed to execute device reset.',
      });
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--bg-elevated)] p-4 rounded-2xl border border-[var(--border-primary)]">
        <div>
          <h3 className="text-sm font-extrabold text-[var(--text-primary)] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-500" />
            <span>Customer License &amp; Device Manager (Super Admin Control Panel)</span>
          </h3>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
            {isHindi
              ? 'ग्राहकों के एक्टिव लाइसेंस, बाउंड डिवाइस (Laptop + Mobile), और 1-Primary-Mobile बाइंडिंग प्रबंधित करें।'
              : 'Search customer licenses by email, mobile, or HWID. Approve device resets to instantly trigger old-device Kill Switch.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadLicenses()}
          className="px-3.5 py-2 rounded-xl hv-surface hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-bold flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Registry</span>
        </button>
      </div>

      {/* Search & Reason Options */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by customer email, mobile, name, or license serial..."
            className="w-full hv-input border rounded-xl pl-9 pr-3.5 py-2.5 text-xs outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={resetReason}
            onChange={(e) => setResetReason(e.target.value)}
            placeholder="Admin reset reason..."
            className="flex-1 hv-input border rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-indigo-500"
          />
          <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] shrink-0 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={clearMobile}
              onChange={(e) => setClearMobile(e.target.checked)}
              className="rounded border-[var(--border-subtle)] text-indigo-600"
            />
            <span>Clear Mobile Lock</span>
          </label>
        </div>
      </div>

      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-[11px] flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          <strong>Anti-Piracy Security Notice:</strong> Customers cannot unlink bound devices themselves. When you click <em>Approve Device / Mobile Reset</em>, all current bound HWIDs move to permanent `revoked_machine_ids`, `license_version` increments, and the old device instantly locks via Kill Switch.
        </span>
      </div>

      {/* License List Table / Cards */}
      {loading ? (
        <div className="py-12 text-center text-[var(--text-muted)] flex items-center justify-center gap-2">
          <RefreshCw className="w-5 h-5 animate-spin text-indigo-500" />
          <span>Loading cloud license registry...</span>
        </div>
      ) : filteredLicenses.length === 0 ? (
        <div className="py-12 text-center text-[var(--text-muted)] bg-[var(--bg-elevated)] rounded-2xl border border-[var(--border-primary)]">
          No cloud licenses found matching "{searchQuery}".
        </div>
      ) : (
        <div className="space-y-3">
          {filteredLicenses.map((lic) => {
            const statusMsg = actionStatus?.id === lic.id ? actionStatus : null;
            return (
              <div
                key={lic.id}
                className="hv-surface border border-[var(--border-primary)] rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-primary)] pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-[var(--text-primary)] text-sm">
                        {lic.registeredOwner}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold hv-pill-indigo border uppercase">
                        {lic.edition} · {lic.validity}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold hv-pill-emerald border">
                        v{lic.licenseVersion}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-1 flex flex-wrap items-center gap-3 font-mono">
                      <span>Serial: <strong>{lic.licenseSerial}</strong></span>
                      {lic.ownerEmail && <span>Email: {lic.ownerEmail}</span>}
                      {lic.ownerPhone && <span>Phone: {lic.ownerPhone}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {onIssueLicenseForLead && (
                      <button
                        type="button"
                        onClick={() =>
                          onIssueLicenseForLead({
                            hwid: lic.boundDevices[0] || '',
                            ownerName: lic.registeredOwner,
                            whatsapp: lic.ownerPhone ? `91${lic.ownerPhone.replace(/\D/g, '')}` : undefined,
                          })
                        }
                        className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-xs flex items-center gap-1 cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Re-Issue / New Key</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={processingId === lic.id}
                      onClick={() => void handleExecuteReset(lic)}
                      className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-extrabold text-xs flex items-center gap-1 cursor-pointer shadow"
                    >
                      {processingId === lic.id ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                      <span>Approve Device / Mobile Reset</span>
                    </button>
                  </div>
                </div>

                {statusMsg && (
                  <div
                    className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                      statusMsg.type === 'success' ? 'hv-pill-emerald' : 'hv-pill-rose'
                    }`}
                  >
                    {statusMsg.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
                    <span>{statusMsg.text}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
                  <div className="hv-elevated p-3 rounded-xl border border-[var(--border-primary)] space-y-1">
                    <div className="font-bold text-[var(--text-secondary)] flex items-center gap-1">
                      <Smartphone className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Primary Bound Mobile</span>
                    </div>
                    <div className="font-mono font-bold text-[var(--text-primary)]">
                      {lic.boundMobile ? `+91 ${lic.boundMobile}` : 'None (1-Mobile Lock Unset)'}
                    </div>
                  </div>

                  <div className="hv-elevated p-3 rounded-xl border border-[var(--border-primary)] space-y-1">
                    <div className="font-bold text-[var(--text-secondary)] flex items-center gap-1">
                      <Cpu className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Active Bound Devices ({lic.boundDevices.length} / {lic.maxDevices})</span>
                    </div>
                    <div className="font-mono text-[var(--text-primary)] truncate">
                      {lic.boundDevices.length > 0 ? lic.boundDevices.join(', ') : 'No active devices bound'}
                    </div>
                  </div>

                  <div className="hv-elevated p-3 rounded-xl border border-[var(--border-primary)] space-y-1">
                    <div className="font-bold text-[var(--text-secondary)] flex items-center gap-1">
                      <Lock className="w-3.5 h-3.5 text-rose-500" />
                      <span>Permanently Revoked HWIDs ({lic.revokedMachineIds.length})</span>
                    </div>
                    <div className="font-mono text-[var(--text-muted)] truncate">
                      {lic.revokedMachineIds.length > 0 ? lic.revokedMachineIds.join(', ') : 'None'}
                    </div>
                  </div>
                </div>

                {lic.lastResetReason && (
                  <div className="text-[10px] text-[var(--text-muted)] italic pt-1">
                    Last reset: {lic.lastResetReason} ({lic.lastResetAtIso ? new Date(lic.lastResetAtIso).toLocaleString() : ''})
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
