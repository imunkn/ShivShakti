import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';

export function BrandLogo({ compact = false, light = true, showText = true, size = 'md' }) {
  const { businessProfile } = useAuth();
  const logoUrl = businessProfile?.logo?.url || '';
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [logoUrl]);

  const sizeClass =
    size === 'lg'
      ? 'h-12 max-w-[140px]'
      : size === 'sm'
        ? 'h-8 max-w-[96px]'
        : compact
          ? 'h-9 max-w-[40px]'
          : 'h-10 max-w-[110px]';

  const boxSize = compact ? 'w-9 h-9' : 'w-10 h-10';

  return (
    <div className="flex items-center gap-2.5 select-none">
      {logoUrl && !imgError ? (
        <div
          className={`flex items-center justify-center rounded-lg shrink-0 overflow-hidden p-1 ${
            light ? 'bg-white/95' : 'bg-white border border-slate-200'
          } ${sizeClass}`}
        >
          <img
            src={logoUrl}
            alt={businessProfile?.businessName || 'Company Logo'}
            onError={() => setImgError(true)}
            className="max-h-full max-w-full w-auto h-auto object-contain"
          />
        </div>
      ) : (
        <div
          className={`flex items-center justify-center rounded-lg shrink-0 ${
            light ? 'bg-[#F26419] text-white' : 'bg-[#0F2C59] text-white'
          } ${boxSize} shadow-sm`}
        >
          <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M18 4L31 11.5V24.5L18 32L5 24.5V11.5L18 4Z" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
            <path d="M18 4V32M5 11.5L31 24.5M31 11.5L5 24.5" stroke="currentColor" strokeWidth="1.2" strokeOpacity="0.4" />
            <path d="M13 14.5H23M18 14.5V24" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {!compact && showText && (
        <div className="leading-tight min-w-0">
          <div className={`font-bold tracking-tight text-sm truncate ${light ? 'text-white' : 'text-[#0F2C59]'}`}>
            SHIVSHAKTI
          </div>
          <div className={`text-[10px] font-semibold tracking-widest uppercase truncate ${light ? 'text-slate-300' : 'text-[#F26419]'}`}>
            ENTERPRISE
          </div>
        </div>
      )}
    </div>
  );
}
