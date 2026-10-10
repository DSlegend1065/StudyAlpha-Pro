import React, { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { StudyProvider } from './context/StudyContext';
import { ToastProvider } from './context/ToastContext';
import { Header } from './components/Header';
import { OfflineBanner } from './components/OfflineBanner';
import { StudentOnboardingModal } from './components/StudentOnboardingModal';
import { ActivationKeyModal } from './components/ActivationKeyModal';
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
import { MotionBlurProvider } from './components/MotionBlurProvider';

function MainAppContent() {
  const { user, profile, loading, isAccessExpired, isSignedIn, showAuthModal, setShowAuthModal } = useAuth();
  
  // Navigation tabs: 'explore' | 'support'
  const [activeNavTab, setActiveNavTab] = useState<'explore' | 'support'>('explore');
  const [activeSubjectId, setActiveSubjectId] = useState<SubjectId | null>(null);
  const [isAdminView, setIsAdminView] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [showAdminPasscodeModal, setShowAdminPasscodeModal] = useState(false);
  const [showAdModal, setShowAdModal] = useState(false);
  const [showTelegramWelcome, setShowTelegramWelcome] = useState(false);
  const [initialLoadingTimer, setInitialLoadingTimer] = useState(false);
  const [isSkipped, setIsSkipped] = useState(true);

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

  // If user is not authenticated in this session, render the Sign In Box immediately!
  const isUserAuthenticated = Boolean((user || profile) && (isSignedIn || localStorage.getItem('study_alpha_session')));

  if (!isUserAuthenticated) {
    return <AuthPage />;
  }

  // Once authenticated in session, show quick start screen on initial startup
  if (initialLoadingTimer && !isSkipped) {
    return <AppLoadingScreen onSkip={handleSkipIntro} />;
  }

  const isOwnerAdmin = profile?.tier === 'admin';
  const hasLocalActiveKey = Boolean(
    profile?.licenseKey ||
    localStorage.getItem('study_alpha_active_license') ||
    localStorage.getItem('study_alpha_device_key_lock_v2')
  );
  // Bring back key code box: non-admin students without a key must activate securely
  const needsKeyInput = !isOwnerAdmin && !hasLocalActiveKey;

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
    <div className="min-h-screen w-full bg-[#050811] text-white font-sans antialiased flex flex-col selection:bg-cyan-400 selection:text-slate-950 relative">
      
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

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-7xl mx-auto p-3 sm:p-6 lg:p-8 min-w-0 overflow-x-hidden">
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

      {/* Admin Security Unlock Passcode Modal */}
      <AdminPasscodeModal
        isOpen={showAdminPasscodeModal}
        onClose={() => setShowAdminPasscodeModal(false)}
        onSuccess={() => {
          setIsAdminView(true);
        }}
      />

      {/* Starting Key Gate (Single-device lock, no proxy, with admin option) */}
      <StudentOnboardingModal
        isOpen={needsKeyInput}
        onComplete={() => {}}
        onOpenAdModal={() => setShowAdModal(true)}
        onOpenAdminPortal={() => setIsAdminView(true)}
      />

      {/* Activation Key Modal for entering / checking key code */}
      <ActivationKeyModal
        isOpen={showKeyModal}
        onClose={() => setShowKeyModal(false)}
        onOpenAdModal={() => {
          setShowKeyModal(false);
          setShowAdModal(true);
        }}
        onOpenAdminPortal={() => {
          setShowKeyModal(false);
          setIsAdminView(true);
        }}
      />

      {/* 4-Minute Ad Watching Reward Modal (Free 69-Hour Key) */}
      <WatchAdRewardModal
        isOpen={showAdModal}
        onClose={() => setShowAdModal(false)}
      />

      {/* Telegram Welcome Modal with uploaded Girl.jpg */}
      <TelegramWelcomeModal
        isOpen={showTelegramWelcome}
        onClose={handleCloseTelegram}
      />

      {/* Direct In-App Sign In Box Modal (Accessible anytime, never lost) */}
      {showAuthModal && (
        <AuthPage isModal={true} onClose={() => setShowAuthModal(false)} />
      )}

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
          <MotionBlurProvider>
            <MainAppContent />
          </MotionBlurProvider>
        </ToastProvider>
      </StudyProvider>
    </AuthProvider>
  );
}
