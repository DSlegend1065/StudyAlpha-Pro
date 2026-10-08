import React from 'react';
import { Home, User, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface BottomNavProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, setActiveTab }) => {
  const { soundEnabled, hapticsEnabled, isAdmin } = useAuth();

  const handleTabClick = (id: string) => {
    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setActiveTab(id);
  };

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 md:hidden border-t border-white/10 bg-[#000000] backdrop-blur-lg px-4 py-2 shadow-2xl">
      <div className="flex items-center justify-around max-w-sm mx-auto">
        <button
          onClick={() => handleTabClick('home')}
          className={`flex flex-col items-center justify-center py-1 px-4 rounded-2xl tab-bounce ${
            activeTab === 'home' ? 'text-violet-400 font-bold' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <div
            className={`flex h-7 w-12 items-center justify-center rounded-full transition-all ${
              activeTab === 'home' ? 'bg-violet-600/20 text-violet-400' : ''
            }`}
          >
            <Home className="w-5 h-5" />
          </div>
          <span className="text-[10px] tracking-tight mt-0.5">Subjects</span>
        </button>

        <button
          onClick={() => handleTabClick('profile')}
          className={`flex flex-col items-center justify-center py-1 px-4 rounded-2xl tab-bounce ${
            activeTab === 'profile' ? 'text-violet-400 font-bold' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <div
            className={`flex h-7 w-12 items-center justify-center rounded-full transition-all ${
              activeTab === 'profile' ? 'bg-violet-600/20 text-violet-400' : ''
            }`}
          >
            <User className="w-5 h-5" />
          </div>
          <span className="text-[10px] tracking-tight mt-0.5">Account / Key</span>
        </button>

        {isAdmin && (
          <button
            onClick={() => handleTabClick('admin')}
            className={`flex flex-col items-center justify-center py-1 px-4 rounded-2xl tab-bounce ${
              activeTab === 'admin' ? 'text-rose-400 font-bold' : 'text-slate-400 hover:text-rose-300'
            }`}
          >
            <div
              className={`flex h-7 w-12 items-center justify-center rounded-full transition-all ${
                activeTab === 'admin' ? 'bg-rose-600/20 text-rose-400' : ''
              }`}
            >
              <ShieldCheck className="w-5 h-5" />
            </div>
            <span className="text-[10px] tracking-tight mt-0.5">Secret Admin</span>
          </button>
        )}
      </div>
    </nav>
  );
};
