import { useState } from 'react';
import { getInitials, isSafeUrl } from '../utils/helpers';

interface AvatarProps {
  src?: string | null;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
  showPresence?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

const DOT_SIZES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-2 h-2 border',
  sm: 'w-2.5 h-2.5 border-2',
  md: 'w-3 h-3 border-2',
  lg: 'w-3.5 h-3.5 border-2',
  xl: 'w-4 h-4 border-2',
};

export function Avatar({
  src,
  name,
  size = 'md',
  isOnline = false,
  showPresence = false,
  className = '',
}: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const validSrc = src && isSafeUrl(src) && !imgFailed ? src : '';

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      {validSrc ? (
        <img
          src={validSrc}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`${SIZE_CLASSES[size]} rounded-full object-cover bg-slate-200 dark:bg-slate-800 ring-1 ring-black/5 dark:ring-white/10`}
        />
      ) : (
        <div
          aria-label={name}
          className={`${SIZE_CLASSES[size]} rounded-full flex items-center justify-center font-semibold bg-gradient-to-br from-teal-600 to-slate-700 text-white ring-1 ring-black/5 dark:ring-white/10 select-none`}
        >
          {getInitials(name)}
        </div>
      )}
      {showPresence && isOnline && (
        <span
          title="Online"
          className={`absolute bottom-0 right-0 ${DOT_SIZES[size]} rounded-full bg-emerald-500 border-white dark:border-slate-900`}
        />
      )}
    </div>
  );
}
