import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Download,
  RefreshCw,
  Smartphone,
  Laptop,
  MessageCircle,
  KeyRound,
  Users,
  CheckCircle2,
  Loader2,
  Mail,
  AlertTriangle,
} from 'lucide-react';
import {
  exportVerifiedLeadsCsv,
  fetchSuperAdminVerifiedLeads,
  VerifiedLeadRecord,
} from '../../utils/mobileVerification';
import { sendTestEmailJsAlert } from '../../utils/emailjsAlerts';

interface VerifiedLeadsLogPanelProps {
  onIssueLicenseForLead?: (lead: VerifiedLeadRecord) => void;
  compact?: boolean;
}

export const VerifiedLeadsLogPanel: React.FC<VerifiedLeadsLogPanelProps> = ({
  onIssueLicenseForLead,
  compact = false,
}) => {
  const [leads, setLeads] = useState<VerifiedLeadRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [deviceFilter, setDeviceFilter] = useState<'ALL' | 'Mobile' | 'Desktop'>('ALL');
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [testEmailStatus, setTestEmailStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const handleSendTestEmail = async () => {
    setSendingTestEmail(true);
    setTestEmailStatus(null);
    try {
      const res = await sendTestEmailJsAlert();
      if (res.success) {
        setTestEmailStatus({
          type: 'success',
          message: `Test Email Alert sent via EmailJS (${res.timestamp || 'IST'}) to support@hisbveda.com & banwarshailendra@gmail.com.`,
        });
      } else {
        setTestEmailStatus({
          type: 'error',
          message: `EmailJS delivery failed: ${res.error || 'Unknown error'}`,
        });
      }
    } finally {
      setSendingTestEmail(false);
    }
  };

  const loadLeads = async () => {
    setLoading(true);
    try {
      const items = await fetchSuperAdminVerifiedLeads();
      setLeads(items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLeads();
  }, []);

  const filteredLeads = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return leads.filter((lead) => {
      if (deviceFilter !== 'ALL' && lead.deviceType !== deviceFilter) return false;
      if (!q) return true;
      return (
        lead.fullName.toLowerCase().includes(q) ||
        lead.businessName.toLowerCase().includes(q) ||
        lead.phone.toLowerCase().includes(q) ||
        (lead.email || '').toLowerCase().includes(q) ||
        (lead.businessType || '').toLowerCase().includes(q) ||
        (lead.city || '').toLowerCase().includes(q) ||
        (lead.machineId || '').toLowerCase().includes(q)
      );
    });
  }, [leads, searchTerm, deviceFilter]);

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl hv-pill-emerald border flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-[var(--text-primary)] flex items-center gap-2">
              <span>Verified Mobile Leads Log</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                {filteredLeads.length}
              </span>
            </h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              Super Admin Only — Every user who verified mobile OTP to unlock HisabVeda ERP
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSendTestEmail()}
            disabled={sendingTestEmail}
            className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white hv-keep-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            {sendingTestEmail ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
            <span>{sendingTestEmail ? 'Sending Test...' : 'Test Email Alert'}</span>
          </button>

          <button
            type="button"
            onClick={() => void loadLeads()}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => exportVerifiedLeadsCsv(filteredLeads)}
            disabled={filteredLeads.length === 0}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white hv-keep-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {testEmailStatus && (
        <div
          className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-start gap-2 ${
            testEmailStatus.type === 'success' ? 'hv-pill-emerald' : 'hv-pill-rose'
          }`}
        >
          {testEmailStatus.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{testEmailStatus.message}</span>
        </div>
      )}

      {/* Search & Device Filter */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search name, business, +91 mobile, or Machine ID..."
            className="w-full hv-input border rounded-xl pl-9 pr-3 py-2 text-xs outline-none focus:border-indigo-500"
          />
        </div>

        <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1 shrink-0">
          {(['ALL', 'Mobile', 'Desktop'] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setDeviceFilter(opt)}
              className={`px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                deviceFilter === opt
                  ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {opt === 'ALL' ? 'All Devices' : opt}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {loading && leads.length === 0 ? (
        <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
          <span>Loading verified leads...</span>
        </div>
      ) : filteredLeads.length === 0 ? (
        <div className="py-10 text-center text-xs text-[var(--text-muted)] border border-dashed border-[var(--border-subtle)] rounded-xl">
          No verified mobile leads recorded yet matching your filter.
        </div>
      ) : (
        <div className={`overflow-x-auto border border-[var(--border-primary)] rounded-xl ${compact ? 'max-h-[340px]' : 'max-h-[460px]'}`}>
          <table className="w-full text-left text-xs border-collapse">
            <thead className="sticky top-0 bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] text-[11px] font-extrabold text-[var(--text-secondary)] uppercase">
              <tr>
                <th className="py-2.5 px-3">Date &amp; Time</th>
                <th className="py-2.5 px-3">User, Business &amp; Email</th>
                <th className="py-2.5 px-3">Verified Mobile</th>
                <th className="py-2.5 px-3">Device / Machine ID</th>
                <th className="py-2.5 px-3">Source / Mode</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-primary)]">
              {filteredLeads.map((lead) => {
                const formattedTime = lead.verifiedAtIso
                  ? new Date(lead.verifiedAtIso).toLocaleString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : '—';
                const waUrl = `https://wa.me/91${lead.phone}?text=${encodeURIComponent(
                  `Hello ${lead.fullName} (${lead.businessName}), thank you for verifying on HisabVeda ERP!`
                )}`;

                return (
                  <tr key={lead.id} className="hover:bg-[var(--hover-surface)] transition-colors">
                    <td className="py-2.5 px-3 text-[11px] text-[var(--text-muted)] whitespace-nowrap font-mono">
                      {formattedTime}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-[var(--text-primary)]">{lead.fullName}</div>
                      {lead.businessName && lead.businessName !== lead.fullName && (
                        <div className="text-[11px] text-[var(--text-secondary)]">{lead.businessName}</div>
                      )}
                      {(lead.businessType || lead.city) && (
                        <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold mt-0.5">
                          {[lead.businessType, lead.city].filter(Boolean).join(' · ')}
                        </div>
                      )}
                      {lead.email && (
                        <div className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400 flex items-center gap-1 mt-0.5">
                          <Mail className="w-3 h-3 shrink-0" />
                          <span>{lead.email}</span>
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>+91 {lead.phone}</span>
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="inline-flex items-center gap-1 text-[11px] font-bold">
                        {lead.deviceType === 'Mobile' ? (
                          <Smartphone className="w-3.5 h-3.5 text-indigo-500" />
                        ) : (
                          <Laptop className="w-3.5 h-3.5 text-sky-500" />
                        )}
                        <span>{lead.deviceType}</span>
                      </div>
                      <div className="text-[10px] font-mono text-[var(--text-muted)] truncate max-w-[160px]" title={lead.machineId}>
                        {lead.machineId}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
                        {lead.source || lead.provider}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25 transition"
                          title={`WhatsApp +91 ${lead.phone}`}
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </a>
                        {onIssueLicenseForLead && (
                          <button
                            type="button"
                            onClick={() => onIssueLicenseForLead(lead)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <KeyRound className="w-3 h-3" />
                            <span>Issue License</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
