import { WALLPAPER_OPTIONS, type ThemeMode } from '../types';

interface WorkspaceBackdropProps {
  wallpaperId: string;
  theme: ThemeMode;
}

export function WorkspaceBackdrop({ wallpaperId, theme }: WorkspaceBackdropProps) {
  const selected = WALLPAPER_OPTIONS.find((w) => w.id === wallpaperId) || WALLPAPER_OPTIONS[0];

  const resolvedImage =
    selected.id === 'default'
      ? theme === 'dark'
        ? '/src/assets/images/bg_celestial_silk_1796827151544.jpg'
        : '/src/assets/images/bg_botanical_glass_1796827153252.jpg'
      : selected.imageUrl;

  if (resolvedImage) {
    return (
      <>
        <img
          src={resolvedImage}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none transition-opacity duration-500"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none bg-gradient-to-b from-white/45 via-white/30 to-white/50 dark:from-slate-950/55 dark:via-slate-950/40 dark:to-slate-950/65"
        />
      </>
    );
  }

  if (selected.id === 'subtle-grid') {
    return (
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none opacity-50 dark:opacity-25"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(148,163,184,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.22) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 pointer-events-none bg-gradient-to-br from-teal-500/8 via-slate-50 to-slate-200/40 dark:from-teal-950/25 dark:via-slate-950 dark:to-slate-900/50"
    />
  );
}
