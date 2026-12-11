import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

interface OfflineIndicatorProps {
  isHindi?: boolean;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ isHindi = false }) => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-16 md:bottom-4 left-3 z-[65] flex items-center gap-2 rounded-xl bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white hv-keep-white shadow-lg border border-amber-400/50 no-print"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {isHindi
          ? 'ऑफ़लाइन मोड — कैश डेटा का उपयोग हो रहा है'
          : 'Offline Mode — Cached data is being used.'}
      </span>
    </div>
  );
};
