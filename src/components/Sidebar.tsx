import React from 'react';
import { Home, User, ShieldCheck, Key, Sparkles, Flame } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onOpenKeyModal: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ activeTab, setActiveTab, onOpenKeyModal }) => {
  const { profile, soundEnabled, hapticsEnabled, isAdmin } = useAuth();

  const handleTabClick = (id: string) => {
    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setActiveTab(id);
  };

  return (
    <aside className="hidden md:flex flex-col w-64 border-r border-white/10 bg-[#000000] p-4 shrink-0 justify-between min-h-[calc(100vh-3.5rem)]">
      <div className="space-y-6">
        {/* Brand Lockup */}
        <div className="flex items-center gap-2.5 px-1 py-1">
          <div className="h-8 w-8 rounded-xl overflow-hidden border border-white/10 shadow-md shrink-0">
            <img
              src="/a_polished_high_contrast_futuristic_neon_gaming.png"
              alt="Study Alpha Logo"
              className="h-full w-full object-cover"
              referrerPolicy="no-referrer"
            />
          </div>
          <div>
            <h2 className="text-xs font-black tracking-wider uppercase text-white font-mono">
              STUDY ALPHA <span className="text-yellow-400 font-black drop-shadow-[0_0_8px_rgba(250,204,21,0.6)]">PRO</span>
            </h2>
          </div>
        </div>

        {/* User Card */}
        <div className="rounded-2xl border border-white/10 bg-[#000000] p-3.5 flex items-center gap-3 shadow-sm">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-violet-600 to-indigo-600 text-white font-bold shadow">
            {profile?.displayName?.[0]?.toUpperCase() || 'S'}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-xs font-bold text-white truncate">{profile?.displayName || 'Student'}</h3>
            <p className="text-[11px] text-slate-400 uppercase font-bold flex items-center gap-1">
              <span className={`inline-block h-2 w-2 rounded-full ${profile?.tier === 'vip' ? 'bg-amber-400' : profile?.tier === 'admin' ? 'bg-rose-400' : 'bg-violet-400'}`} />
              {profile?.tier || 'normal'} tier
            </p>
          </div>
        </div>

        {/* Navigation Items */}
        <div className="space-y-1">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-3 mb-2">
            Study Navigation
          </p>

          <button
            onClick={() => handleTabClick('home')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold tab-bounce ${
              activeTab === 'home'
                ? 'bg-violet-600 text-white shadow-lg shadow-violet-600/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-900'
            }`}
          >
            <Home className="w-4 h-4 shrink-0" />
            <span>All Subject Folders</span>
          </button>

          <button
            onClick={() => handleTabClick('profile')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold tab-bounce ${
              activeTab === 'profile'
                ? 'bg-violet-600 text-white shadow-lg shadow-violet-600/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-900'
            }`}
          >
            <User className="w-4 h-4 shrink-0" />
            <span>Account & Key Settings</span>
          </button>

          {isAdmin && (
            <button
              onClick={() => handleTabClick('admin')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold tab-bounce ${
                activeTab === 'admin'
                  ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30'
                  : 'text-rose-400 hover:text-rose-200 hover:bg-rose-950/40'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Secret Admin Portal</span>
            </button>
          )}
        </div>
      </div>

      {/* Key Status Footer Action */}
      <div className="pt-4 border-t border-slate-800/80">
        <button
          onClick={onOpenKeyModal}
          className="w-full rounded-xl bg-gradient-to-r from-violet-950/60 via-slate-900 to-black border border-violet-500/30 p-3 flex items-center gap-2.5 text-left hover:border-violet-500/50 transition group"
        >
          <Key className="w-4 h-4 text-amber-400 shrink-0 group-hover:rotate-12 transition-transform" />
          <div className="min-w-0 flex-1">
            <span className="text-xs font-bold text-white block truncate">License Key Status</span>
            <span className="text-[10px] text-slate-400 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-violet-400" />
              {profile?.licenseKey ? `Key: ${profile.licenseKey}` : 'Redeem Key Code'}
            </span>
          </div>
        </button>
      </div>
    </aside>
  );
};
