import React, { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { StudyProvider } from './context/StudyContext';
import { ToastProvider } from './context/ToastContext';
import { Header } from './components/Header';
import { OfflineBanner } from './components/OfflineBanner';
import { AppLoadingScreen } from './components/AppLoadingScreen';
import { TelegramWelcomeModal } from './components/TelegramWelcomeModal';
import { SupportView } from './components/SupportView';
import { Footer } from './components/Footer';

import { SubjectId } from './types';
import { AuthPage } from './pages/AuthPage';
import { HomeSubjectsPage } from './pages/HomeSubjectsPage';
import { SubjectMaterialsPage } from './pages/SubjectMaterialsPage';
import { AdminPortalPage } from './pages/AdminPortalPage';
import { AdminPasscodeModal } from './components/AdminPasscodeModal';
import { MotionBlurProvider } from './components/MotionBlurProvider';
import { getDeviceFingerprint } from './utils/security';

function MainAppContent() {
  const { user, profile, loading, isAccessExpired, isSignedIn, showAuthModal, setShowAuthModal } = useAuth();
  
  // Navigation tabs: 'explore' | 'support'
  const [activeNavTab, setActiveNavTab] = useState<'explore' | 'support'>('explore');
  const [activeSubjectId, setActiveSubjectId] = useState<SubjectId | null>(null);
  const [isAdminView, setIsAdminView] = useState(false);
  const [showAdminPasscodeModal, setShowAdminPasscodeModal] = useState(false);
  const [showTelegramWelcome, setShowTelegramWelcome] = useState(false);
  const [showIntro, setShowIntro] = useState(true);

  // Telegram welcome modal auto-popup disabled
  useEffect(() => {
    setShowTelegramWelcome(false);
  }, []);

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

  // TEMPORARILY REMOVED SIGN IN FEATURE AS REQUESTED
  // if (!isSignedIn || !user) {
  //   return <AuthPage isModal={false} />;
  // }

  const isOwnerAdmin = profile?.tier === 'admin';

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
    <>
      {/* Intro Animation Screen */}
      {showIntro && (
        <AppLoadingScreen
          onComplete={() => setShowIntro(false)}
          onSkip={() => setShowIntro(false)}
        />
      )}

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
              onOpenKeyModal={() => {}}
            />
          ) : activeNavTab === 'support' ? (
            <SupportView
              onOpenKeyModal={() => {}}
            />
          ) : (
            <HomeSubjectsPage
              onSelectSubject={handleSelectSubject}
              onOpenKeyModal={() => {}}
              onOpenAdmin={handleOpenAdmin}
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
    </>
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
