import React, { useState } from 'react';
import { getDisplayAppVersion, normalizeVersionTag } from '../utils/version';

export const HISABVEDA_LOGO_PATH = './hv-app-192.png';
const HISABVEDA_LOGO_SVG_FALLBACK = './icon.svg';

interface HisabvedaLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  variant?: 'badge' | 'full';
  className?: string;
  softwareVersion?: string;
}

const InlineLogoCrest: React.FC<{ className?: string }> = ({ className = 'w-full h-full' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-label="HisabVeda ERP"
    role="img"
  >
    <defs>
      <linearGradient id="hvCrestBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#0f172a" />
        <stop offset="100%" stopColor="#064e3b" />
      </linearGradient>
      <linearGradient id="hvCrestGold" x1="12" y1="16" x2="52" y2="48" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#fbbf24" />
        <stop offset="100%" stopColor="#f59e0b" />
      </linearGradient>
      <linearGradient id="hvCrestEmerald" x1="20" y1="48" x2="52" y2="14" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#10b981" />
        <stop offset="100%" stopColor="#34d399" />
      </linearGradient>
    </defs>
    <rect width="64" height="64" rx="14" fill="url(#hvCrestBg)" />
    <path
      d="M12 22C12 19.8 13.8 18 16 18H29C30.7 18 32 19.3 32 21V46C32 44.3 30.7 43 29 43H16C13.8 43 12 41.2 12 39V22Z"
      fill="url(#hvCrestGold)"
      opacity="0.92"
    />
    <path
      d="M52 22C52 19.8 50.2 18 48 18H35C33.3 18 32 19.3 32 21V46C32 44.3 33.3 43 35 43H48C50.2 43 52 41.2 52 39V22Z"
      fill="#ecfdf5"
      opacity="0.95"
    />
    <path
      d="M18 33L28 43L48 19"
      stroke="url(#hvCrestEmerald)"
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M40 19H48V27"
      stroke="url(#hvCrestEmerald)"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const LogoImage: React.FC<{ alt: string; className: string }> = ({ alt, className }) => {
  const [fallbackStage, setFallbackStage] = useState<0 | 1 | 2>(0);

  if (fallbackStage === 2) {
    return <InlineLogoCrest className="w-full h-full select-none" />;
  }

  return (
    <img
      src={fallbackStage === 0 ? HISABVEDA_LOGO_PATH : HISABVEDA_LOGO_SVG_FALLBACK}
      alt={alt}
      className={className}
      draggable={false}
      onError={() => setFallbackStage((prev) => (prev === 0 ? 1 : 2))}
    />
  );
};

export const HisabvedaLogo: React.FC<HisabvedaLogoProps> = ({
  size = 'md',
  showText = true,
  variant = 'badge',
  className = '',
  softwareVersion
}) => {
  const displayVersionTag = softwareVersion
    ? normalizeVersionTag(softwareVersion)
    : getDisplayAppVersion();
  const sizeMap = {
    sm: { box: 'w-9 h-9', fullBox: 'w-14 h-14', text: 'text-sm', sub: 'text-[9px]' },
    md: { box: 'w-11 h-11', fullBox: 'w-20 h-20', text: 'text-base', sub: 'text-[10px]' },
    lg: { box: 'w-14 h-14', fullBox: 'w-24 h-24', text: 'text-lg', sub: 'text-xs' },
    xl: { box: 'w-16 h-16', fullBox: 'w-32 h-32', text: 'text-2xl', sub: 'text-sm' }
  };

  const dim = sizeMap[size];

  if (variant === 'full') {
    return (
      <div className={`inline-flex flex-col items-center gap-2 ${className}`}>
        <div className="relative group">
          {/* Outer Animated Halo Glow (Gold + Emerald + Navy) */}
          <div className="absolute -inset-1.5 rounded-3xl bg-gradient-to-tr from-amber-400 via-emerald-400 to-sky-500 opacity-55 blur-md group-hover:opacity-90 group-hover:blur-lg transition duration-500 pointer-events-none" />
          {/* Metallic Border Ring */}
          <div className="relative p-[2px] rounded-2xl bg-gradient-to-br from-amber-300 via-emerald-400 to-sky-500 shadow-2xl shadow-emerald-950/50 transition-transform duration-300 group-hover:scale-[1.03]">
            {/* Crisp Pearl Showcase Card */}
            <div className={`${dim.fullBox} rounded-[14px] bg-gradient-to-b from-white via-slate-50 to-emerald-50/40 p-1.5 flex items-center justify-center overflow-hidden relative`}>
              {/* Subtle Glass Highlight */}
              <div className="absolute inset-x-0 top-0 h-1/3 bg-gradient-to-b from-white/70 to-transparent pointer-events-none" />
              <LogoImage
                alt="HisabVeda ERP Accounting Solution Logo"
                className="w-full h-full object-contain relative z-10 drop-shadow-sm select-none"
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      {/* Attractive Illuminated Emblem Medallion using Bundled Local Logo */}
      <div
        className={`relative ${dim.box} rounded-2xl p-[1.5px] shadow-lg shadow-emerald-500/20 group hover:shadow-amber-400/35 transition-all duration-300 shrink-0`}
      >
        {/* Shimmering Gold + Emerald + Sky Border */}
        <div className="absolute inset-0 rounded-2xl bg-gradient-to-tr from-amber-400 via-emerald-400 to-sky-500 opacity-85 group-hover:opacity-100 transition duration-300" />
        <div className="absolute -inset-0.5 rounded-2xl bg-gradient-to-tr from-amber-400/30 via-emerald-400/30 to-sky-500/30 blur-[3px] opacity-60 group-hover:opacity-100 transition duration-300 pointer-events-none" />

        {/* Inner White Pearl Medallion centered cleanly on the Book & Growth V Crest */}
        <div className="relative w-full h-full bg-white rounded-[14px] flex items-center justify-center overflow-hidden shadow-inner">
          <LogoImage
            alt="HisabVeda ERP"
            className="w-full h-full object-contain p-0.5 transition-transform duration-300 group-hover:scale-105 select-none"
          />
        </div>
      </div>

      {/* Brand Typography */}
      {showText && (
        <div className="flex flex-col leading-none">
          <div className="flex items-center gap-1">
            <span className={`hv-logo-hisab font-black tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-500 ${dim.text} leading-tight`}>
              HISAB
            </span>
            <span className={`hv-logo-veda font-black tracking-wide text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-500 ${dim.text} leading-tight`}>
              VEDA
            </span>
          </div>
          <div className="flex items-center gap-1.5 mt-0.5">
            <span className={`hv-logo-sub font-bold tracking-widest uppercase text-amber-400 ${dim.sub}`}>
              हिसाबवेद
            </span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="hv-logo-badge text-[9px] font-mono text-emerald-300 font-bold bg-emerald-500/15 px-1.5 py-0.5 rounded border border-emerald-500/40">
              ERP {displayVersionTag}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

// Backward-compatible alias
export const SnaLogo = HisabvedaLogo;
