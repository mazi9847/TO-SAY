import {
  Bell,
  Compass,
  Film,
  Home,
  LogOut,
  MessageSquare,
  Moon,
  Phone,
  PlusSquare,
  Radio,
  Settings,
  Sun,
} from 'lucide-react';
import type { ActiveNavTab, PublicProfile, ThemeMode } from '../types';
import { Avatar } from './Avatar';

interface NavigationRailProps {
  activeTab: ActiveNavTab;
  onSelectTab: (tab: ActiveNavTab) => void;
  onOpenCreate: () => void;
  totalUnread: number;
  unreadNotifications: number;
  activeLiveCount: number;
  theme: ThemeMode;
  onToggleTheme: () => void;
  profile: PublicProfile;
  onSignOut?: () => void;
  hideMobileBar?: boolean;
}

export function NavigationRail({
  activeTab,
  onSelectTab,
  onOpenCreate,
  totalUnread,
  unreadNotifications,
  activeLiveCount,
  theme,
  onToggleTheme,
  profile,
  onSignOut,
  hideMobileBar = false,
}: NavigationRailProps) {
  const desktopItems: {
    id: ActiveNavTab | 'create';
    label: string;
    icon: typeof Home;
    badge?: number;
    badgeTone?: 'teal' | 'rose';
  }[] = [
    { id: 'feed', label: 'Home', icon: Home },
    { id: 'explore', label: 'Explore', icon: Compass },
    { id: 'reels', label: 'Reels', icon: Film },
    {
      id: 'live',
      label: 'Live',
      icon: Radio,
      badge: activeLiveCount,
      badgeTone: 'rose',
    },
    { id: 'chats', label: 'Direct', icon: MessageSquare, badge: totalUnread },
    { id: 'create', label: 'Create', icon: PlusSquare },
    {
      id: 'notifications',
      label: 'Notify',
      icon: Bell,
      badge: unreadNotifications,
      badgeTone: 'rose',
    },
    { id: 'calls', label: 'Calls', icon: Phone },
  ];

  return (
    <>
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden md:flex flex-col items-center justify-between w-[74px] shrink-0 py-3 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-r border-slate-200 dark:border-slate-800 z-20">
        <div className="flex flex-col items-center gap-1.5 w-full px-2 overflow-y-auto no-scrollbar">
          <button
            type="button"
            onClick={() => onSelectTab('feed')}
            className="w-11 h-11 rounded-xl bg-teal-600 text-white flex items-center justify-center mb-2 shrink-0 shadow-xs hover:bg-teal-700 transition-colors font-semibold text-base"
            title="TO SAY Home"
          >
            TS
          </button>

          {desktopItems.map((item) => {
            const Icon = item.icon;
            const active = item.id !== 'create' && activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'create') onOpenCreate();
                  else onSelectTab(item.id);
                }}
                title={item.label}
                aria-label={item.label}
                className={`relative w-12 h-11 shrink-0 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active
                    ? 'bg-teal-50 dark:bg-teal-950/70 text-teal-700 dark:text-teal-300'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span className="text-[10px] font-medium leading-none">{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`absolute top-1 right-1 min-w-[16px] h-[16px] px-1 rounded-full text-white text-[9px] font-semibold flex items-center justify-center tabular-nums ${
                      item.badgeTone === 'rose' ? 'bg-rose-600' : 'bg-teal-600'
                    }`}
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col items-center gap-1.5 w-full px-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 shrink-0">

          <button
            type="button"
            onClick={() => onSelectTab('settings')}
            title="Settings"
            aria-label="Settings"
            className={`w-11 h-9 rounded-xl flex items-center justify-center transition-colors ${
              activeTab === 'settings'
                ? 'bg-teal-50 dark:bg-teal-950/70 text-teal-700 dark:text-teal-300'
                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Settings className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label="Toggle theme"
            className="w-11 h-9 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('profile')}
            title={`@${profile.username}`}
            aria-label="Profile"
            className={`rounded-full p-0.5 transition-all ${
              activeTab === 'profile'
                ? 'ring-2 ring-teal-600'
                : 'ring-2 ring-transparent hover:ring-teal-500/40'
            }`}
          >
            <Avatar
              src={profile.photoUrl}
              name={profile.displayName}
              size="sm"
              isOnline={profile.isOnline}
              showPresence={profile.showOnlineStatus}
            />
          </button>

          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              title="Sign Out"
              aria-label="Sign Out"
              className="w-11 h-9 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
            >
              <LogOut className="w-[17px] h-[17px]" />
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Bottom 5-Button Navigation Bar (<= 15% mobile height, >= 44px touch targets) */}
      {!hideMobileBar && (
        <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-lg border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center px-1">
          <button
            type="button"
            onClick={() => onSelectTab('feed')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 rounded-xl ${
              activeTab === 'feed' ? 'text-teal-600 dark:text-teal-400' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Home className="w-5 h-5" />
            <span className="text-[10px] font-medium leading-none">Home</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('explore')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 rounded-xl ${
              activeTab === 'explore' ? 'text-teal-600 dark:text-teal-400' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Compass className="w-5 h-5" />
            <span className="text-[10px] font-medium leading-none">Explore</span>
          </button>

          <button
            type="button"
            onClick={onOpenCreate}
            className="min-h-[44px] flex flex-col items-center justify-center gap-1 rounded-xl text-teal-600 dark:text-teal-400"
          >
            <PlusSquare className="w-5 h-5" />
            <span className="text-[10px] font-medium leading-none">Create</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('reels')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 rounded-xl ${
              activeTab === 'reels' ? 'text-teal-600 dark:text-teal-400' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Film className="w-5 h-5" />
            <span className="text-[10px] font-medium leading-none">Reels</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('profile')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 rounded-xl ${
              activeTab === 'profile' ? 'text-teal-600 dark:text-teal-400' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Avatar src={profile.photoUrl} name={profile.displayName} size="xs" />
            <span className="text-[10px] font-medium leading-none">Profile</span>
          </button>
        </nav>
      )}
    </>
  );
}
