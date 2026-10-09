import React, { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { StudyProvider } from './context/StudyContext';
import { ToastProvider } from './context/ToastContext';
import { Header } from './components/Header';
import { OfflineBanner } from './components/OfflineBanner';
import { ActivationKeyModal } from './components/ActivationKeyModal';
import { StudentOnboardingModal } from './components/StudentOnboardingModal';
import { WatchAdRewardModal } from './components/WatchAdRewardModal';
import { TelegramWelcomeModal } from './components/TelegramWelcomeModal';
import { SupportView } from './components/SupportView';
import { AppLoadingScreen } from './components/AppLoadingScreen';
import { Footer } from './components/Footer';

import { SubjectId } from './types';
import { AuthPage } from './pages/AuthPage';
import { HomeSubjectsPage } from './pages/HomeSubjectsPage';
import { SubjectMaterialsPage } from './pages/SubjectMaterialsPage';
import { AdminPortalPage } from './pages/AdminPortalPage';
import { AdminPasscodeModal } from './components/AdminPasscodeModal';

function MainAppContent() {
  const { user, profile, loading, isAccessExpired } = useAuth();
  
  // Navigation tabs: 'explore' | 'support'
  const [activeNavTab, setActiveNavTab] = useState<'explore' | 'support'>('explore');
  const [activeSubjectId, setActiveSubjectId] = useState<SubjectId | null>(null);
  const [isAdminView, setIsAdminView] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [showAdminPasscodeModal, setShowAdminPasscodeModal] = useState(false);
  const [showAdModal, setShowAdModal] = useState(false);
  const [showTelegramWelcome, setShowTelegramWelcome] = useState(false);
  const [initialLoadingTimer, setInitialLoadingTimer] = useState(true);
  const [isSkipped, setIsSkipped] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setInitialLoadingTimer(false);
    }, 1000); // Quick 1-second start
    return () => clearTimeout(timer);
  }, []);

  const handleSkipIntro = () => {
    setInitialLoadingTimer(false);
    setIsSkipped(true);
  };

  // Show Telegram Welcome Modal when user first enters home page after login
  useEffect(() => {
    if (user && !loading && (!initialLoadingTimer || isSkipped)) {
      try {
        const hasSeenTelegram =
          localStorage.getItem('study_alpha_telegram_welcomed') ||
          sessionStorage.getItem('study_alpha_telegram_welcomed');
        if (!hasSeenTelegram) {
          const popupTimer = setTimeout(() => {
            setShowTelegramWelcome(true);
          }, 800);
          return () => clearTimeout(popupTimer);
        }
      } catch {}
    }
  }, [user, loading, initialLoadingTimer, isSkipped]);

  // Dynamically inject Google AdSense script tag when Publisher ID is saved
  useEffect(() => {
    try {
      const pubId =
        localStorage.getItem('study_alpha_adsense_pub') ||
        localStorage.getItem('study_alpha_adsense_pub_id');
      if (pubId && pubId.length > 5 && !document.getElementById('google-adsense-script')) {
        const rawId = pubId.trim();
        const cleanId = rawId.startsWith('ca-pub-') ? rawId : (rawId.startsWith('pub-') ? `ca-${rawId}` : `ca-pub-${rawId}`);
        const script = document.createElement('script');
        script.id = 'google-adsense-script';
        script.async = true;
        script.crossOrigin = 'anonymous';
        script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${cleanId}`;
        document.head.appendChild(script);
      }
    } catch {}
  }, []);

  const handleCloseTelegram = () => {
    setShowTelegramWelcome(false);
    try {
      localStorage.setItem('study_alpha_telegram_welcomed', 'true');
      sessionStorage.setItem('study_alpha_telegram_welcomed', 'true');
    } catch {}
  };

  // 1. If still loading initial authentication state, show loading screen
  if (loading) {
    return <AppLoadingScreen onSkip={handleSkipIntro} />;
  }

  // 2. If finished loading and user is not authenticated, display Sign In Screen (AuthPage)
  if (!user) {
    return <AuthPage />;
  }

  // 3. If user is authenticated, show short start loading screen
  if (initialLoadingTimer && !isSkipped) {
    return <AppLoadingScreen onSkip={handleSkipIntro} />;
  }

  const isOwnerAdmin = profile?.tier === 'admin';
  // Key code entering temporarily removed as requested
  const needsKeyInput = false;

  const handleOpenAdmin = () => {
    const isUnlocked = isOwnerAdmin || sessionStorage.getItem('study_alpha_admin_pin_unlocked') === 'true';
    if (isUnlocked) {
      setIsAdminView(true);
    } else {
      setShowAdminPasscodeModal(true);
    }
  };

  const handleSelectSubject = (id: SubjectId) => {
    setActiveSubjectId(id);
    setIsAdminView(false);
  };

  const handleBackToBatches = () => {
    setActiveSubjectId(null);
    setIsAdminView(false);
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] dark:bg-black text-slate-900 dark:text-white font-sans antialiased flex flex-col selection:bg-blue-500 selection:text-white relative">
      
      {/* Top Header */}
      <Header
        activeNavTab={activeNavTab}
        setActiveNavTab={(tab) => {
          setActiveNavTab(tab);
          setActiveSubjectId(null);
          setIsAdminView(false);
        }}
        isInsideSubject={Boolean(activeSubjectId || isAdminView)}
        onBackToBatches={handleBackToBatches}
        onOpenAdmin={handleOpenAdmin}
        onOpenAdModal={() => setShowAdModal(true)}
      />

      <OfflineBanner />

      {/* Admin Quick Switcher Strip */}
      {isOwnerAdmin && !isAdminView && (
        <div className="mx-auto w-full max-w-7xl px-4 pt-3">
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-white dark:bg-[#0a0a0a] border border-emerald-200 dark:border-emerald-800/60 px-4 py-2 shadow-xs transition-colors">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              <span className="text-xs font-black text-emerald-800 dark:text-emerald-300">Admin Mode Active</span>
              <span className="hidden md:inline text-[11px] text-slate-500 dark:text-slate-400">
                — Full privileges to publish Google Drive links &amp; manage keys
              </span>
            </div>

            <button
              onClick={() => setIsAdminView(true)}
              className="flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 px-3.5 py-1 text-xs font-black text-white shadow-xs transition active:scale-95 shrink-0"
            >
              <span>Admin Portal</span>
              <span>⚡</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 min-w-0">
        {isAdminView ? (
          <AdminPortalPage onSwitchToLiveMode={() => setIsAdminView(false)} />
        ) : activeSubjectId ? (
          <SubjectMaterialsPage
            subjectId={activeSubjectId}
            onBack={handleBackToBatches}
            onOpenKeyModal={() => setShowKeyModal(true)}
          />
        ) : activeNavTab === 'support' ? (
          <SupportView
            onOpenKeyModal={() => setShowKeyModal(true)}
            onOpenAdModal={() => setShowAdModal(true)}
          />
        ) : (
          <HomeSubjectsPage
            onSelectSubject={handleSelectSubject}
            onOpenKeyModal={() => setShowKeyModal(true)}
            onOpenAdModal={() => setShowAdModal(true)}
          />
        )}
      </main>

      {/* Key Redemption Modal */}
      <ActivationKeyModal
        isOpen={showKeyModal}
        onClose={() => setShowKeyModal(false)}
        onOpenAdModal={() => setShowAdModal(true)}
      />

      {/* Admin Security Unlock Passcode Modal (Code: 691469) */}
      <AdminPasscodeModal
        isOpen={showAdminPasscodeModal}
        onClose={() => setShowAdminPasscodeModal(false)}
        onSuccess={() => {
          setIsAdminView(true);
        }}
      />

      {/* Starting Key Gate */}
      <StudentOnboardingModal
        isOpen={needsKeyInput}
        onComplete={() => {}}
        onOpenAdModal={() => setShowAdModal(true)}
      />

      {/* 4-Minute Ad Watching Reward Modal (Free 25-Hour Key) */}
      <WatchAdRewardModal
        isOpen={showAdModal}
        onClose={() => setShowAdModal(false)}
      />

      {/* Telegram Welcome Modal with uploaded Girl.jpg */}
      <TelegramWelcomeModal
        isOpen={showTelegramWelcome}
        onClose={handleCloseTelegram}
      />

      {/* Pure Bottom Footer */}
      <Footer />

    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <StudyProvider>
        <ToastProvider>
          <MainAppContent />
        </ToastProvider>
      </StudyProvider>
    </AuthProvider>
  );
}
