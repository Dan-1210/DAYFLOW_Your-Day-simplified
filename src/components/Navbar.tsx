import React, { useState, useEffect } from 'react';
import { 
  Sparkles, 
  Calendar, 
  Mail, 
  HardDrive, 
  LayoutDashboard, 
  Settings, 
  Bot, 
  Clock, 
  RefreshCw, 
  Sun, 
  Menu, 
  X,
  LogOut,
  ShieldCheck,
  ChevronDown
} from 'lucide-react';
import { ActiveTab, AuthUser } from '../types/dayflow';

interface NavbarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  isDemoMode: boolean;
  onRefreshAll: () => void;
  isRefreshing: boolean;
  unreadEmailCount: number;
  conflictCount: number;
  user: AuthUser | null;
  onSignIn: () => void;
  onSignOut: () => void;
  isSigningIn?: boolean;
  isAdmin?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  isDemoMode,
  onRefreshAll,
  isRefreshing,
  unreadEmailCount,
  conflictCount,
  user,
  onSignIn,
  onSignOut,
  isSigningIn = false,
  isAdmin = false
}) => {
  const [currentTime, setCurrentTime] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 10000);
    return () => clearInterval(interval);
  }, []);

  const navItems: { id: ActiveTab; label: string; mobileLabel: string; icon: React.ReactNode; badge?: number; alert?: boolean }[] = [
    { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4 shrink-0" /> },
    { id: 'briefing', label: 'Briefing', mobileLabel: 'Daily Briefing', icon: <Sparkles className="w-4 h-4 shrink-0 text-amber-500" /> },
    { id: 'inbox', label: 'Inbox', mobileLabel: 'Inbox Insights', icon: <Mail className="w-4 h-4 shrink-0" />, badge: unreadEmailCount },
    { id: 'calendar', label: 'Calendar', mobileLabel: 'Calendar', icon: <Calendar className="w-4 h-4 shrink-0" />, alert: conflictCount > 0 },
    { id: 'drive', label: 'Drive', mobileLabel: 'Drive Activity', icon: <HardDrive className="w-4 h-4 shrink-0" /> },
    { id: 'assistant', label: 'Assistant', mobileLabel: 'AI Assistant', icon: <Bot className="w-4 h-4 shrink-0 text-indigo-600" /> },
    { id: 'settings', label: 'Settings', mobileLabel: 'Settings', icon: <Settings className="w-4 h-4 shrink-0" /> },
    ...(isAdmin ? [{ id: 'admin' as ActiveTab, label: 'Admin', mobileLabel: 'Admin Console', icon: <ShieldCheck className="w-4 h-4 shrink-0 text-purple-600" /> }] : [])
  ];

  const userDisplayName = user?.displayName || user?.email?.split('@')[0] || (isDemoMode ? 'Alex Chen (Demo)' : 'Guest');
  const userInitials = (user?.displayName || user?.email || 'U').substring(0, 2).toUpperCase();

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
      {/* Top micro bar */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-slate-200 text-xs py-1.5 px-4 sm:px-6 lg:px-8">
        <div className="max-w-[1440px] mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2 text-[11px]">
            {isDemoMode && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/30">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span>
                Demonstration Mode Active
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-slate-300 font-mono tabular-nums">
            <Clock className="w-3 h-3 text-slate-400" />
            <span>{currentTime || '08:00 AM'}</span>
          </div>
        </div>
      </div>

      {/* Main Navbar */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-4 h-16">
          {/* Logo & Brand */}
          <div className="flex items-center shrink-0">
            <button
              onClick={() => setActiveTab('dashboard')}
              className="flex items-center gap-2.5 text-left group transition cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-amber-400 p-[1.5px] shadow-sm group-hover:scale-105 transition-transform duration-200 shrink-0">
                <div className="w-full h-full bg-white rounded-[10px] flex items-center justify-center">
                  <div className="w-5.5 h-5.5 rounded-lg bg-gradient-to-br from-indigo-600 to-indigo-800 flex items-center justify-center text-white font-bold text-xs shadow-inner">
                    <Sun className="w-3.5 h-3.5 text-amber-300" />
                  </div>
                </div>
              </div>
              <div className="whitespace-nowrap">
                <span className="text-base font-bold tracking-tight text-slate-900 group-hover:text-indigo-600 transition block leading-tight">
                  DAYFLOW
                </span>
                <p className="text-[11px] font-medium text-slate-500 tracking-tight hidden xl:block leading-tight">
                  Your Day, Simplified
                </p>
              </div>
            </button>
          </div>

          {/* Desktop Nav Items - ONLY visible when authenticated or in demonstration mode */}
          {(user || isDemoMode) && (
            <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-1 xl:gap-1.5 min-w-0">
              {navItems.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setActiveTab(item.id)}
                    title={item.mobileLabel}
                    className={`relative inline-flex items-center gap-1.5 px-2.5 xl:px-3.5 py-2 rounded-lg text-[13px] whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer ${
                      isActive
                        ? 'bg-indigo-50 text-indigo-700 font-semibold'
                        : 'text-slate-600 font-medium hover:text-slate-900 hover:bg-slate-100/80'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className="inline-flex items-center justify-center px-1.5 py-0.5 min-w-[18px] text-[10px] leading-none font-bold rounded-full bg-rose-500 text-white">
                        {item.badge}
                      </span>
                    )}
                    {item.alert && (
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          {/* Right Action buttons */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {/* Sync Refresh Button */}
            <button
              onClick={onRefreshAll}
              disabled={isRefreshing}
              title="Refresh workspace feeds"
              aria-label="Refresh workspace feeds"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/80 transition cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-indigo-600' : ''}`} />
            </button>

            {/* Real User Profile or Google Sign In Button */}
            {user ? (
              <div className="relative">
                <button
                  onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                  className="flex items-center gap-2 py-1.5 pl-1.5 pr-2.5 rounded-xl hover:bg-slate-50 border border-slate-200/80 transition cursor-pointer max-w-[190px]"
                  title={`${userDisplayName}${user.email ? ` (${user.email})` : ''}`}
                >
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={userDisplayName}
                      className="w-7 h-7 rounded-full object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-600 text-white font-semibold text-xs flex items-center justify-center shadow-xs shrink-0">
                      {userInitials}
                    </div>
                  )}
                  <span className="hidden md:block text-xs font-semibold text-slate-800 truncate min-w-0">
                    {userDisplayName}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0 hidden md:block" />
                </button>

                {/* Dropdown Menu */}
                {profileDropdownOpen && (
                  <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-white shadow-xl border border-slate-200 py-2 z-50 animate-fade-in">
                    <div className="px-4 py-2.5 border-b border-slate-100">
                      <p className="text-xs font-bold text-slate-900 truncate">{userDisplayName}</p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">{user.email}</p>
                    </div>

                    <button
                      onClick={() => {
                        setActiveTab('settings');
                        setProfileDropdownOpen(false);
                      }}
                      className="w-full text-left px-4 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2 font-medium"
                    >
                      <Settings className="w-3.5 h-3.5 text-slate-500" />
                      <span>Connections & Settings</span>
                    </button>

                    {isAdmin && (
                      <button
                        onClick={() => {
                          setActiveTab('admin');
                          setProfileDropdownOpen(false);
                        }}
                        className="w-full text-left px-4 py-2 text-xs text-purple-700 hover:bg-purple-50 flex items-center gap-2 font-semibold"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-purple-600" />
                        <span>Admin Console</span>
                      </button>
                    )}

                    <button
                      onClick={() => {
                        onSignOut();
                        setProfileDropdownOpen(false);
                      }}
                      className="w-full text-left px-4 py-2 text-xs text-rose-600 hover:bg-rose-50 flex items-center gap-2 font-semibold"
                    >
                      <LogOut className="w-3.5 h-3.5 text-rose-500" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={onSignIn}
                disabled={isSigningIn}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs shadow-2xs transition active:scale-98 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                title="Sign in with your Google account"
              >
                {isSigningIn ? (
                  <span className="w-3.5 h-3.5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="w-3.5 h-3.5">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
                  </svg>
                )}
                <span>{isSigningIn ? 'Signing in...' : 'Sign in'}</span>
              </button>
            )}

            {/* Mobile Hamburger - Only when authenticated or demo mode */}
            {(user || isDemoMode) && (
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                aria-label="Toggle navigation menu"
                className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 border border-slate-200/70"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Menu Dropdown */}
      {(user || isDemoMode) && mobileMenuOpen && (
        <div className="lg:hidden border-t border-slate-200 bg-white/95 backdrop-blur-md px-4 py-3 space-y-1 shadow-lg">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-semibold transition ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700 border border-indigo-100'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3">
                  {item.icon}
                  <span>{item.mobileLabel}</span>
                </div>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-rose-500 text-white">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
};
