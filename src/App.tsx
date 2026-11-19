import React, { useState, useEffect } from 'react';
import { MotionConfig, motion } from 'framer-motion';
import { StudyProvider, useStudy } from './context/StudyContext';
import { MotionBlurProvider, useMotionBlur } from './context/MotionBlurContext';
import {
  initSilentBackgroundOptimizer,
  runSilentRuntimeOptimization
} from './services/backgroundOptimizerService';
import { Header } from './components/Header';
import { HomePage } from './pages/HomePage';
import { SubjectMaterialsPage } from './pages/SubjectMaterialsPage';
import { AdminPortalPage } from './pages/AdminPortalPage';
import { SupportPage } from './pages/SupportPage';
import { LiveClassroomHub } from './components/LiveClassroomHub';
import { LiveNotificationPermissionPrompt } from './components/LiveNotificationPermissionPrompt';
import { LecturePlayerModal } from './components/LecturePlayerModal';
import { StudyPhotoPreviewModal } from './components/StudyPhotoPreviewModal';
import { AppLoadingScreen } from './components/AppLoadingScreen';
import { GoogleSignInGate } from './components/GoogleSignInGate';
import { WelcomeBootOnboarding, ModeSwitchWelcomeOverlay } from './components/WelcomeBootOnboarding';
import { AdminPinModal } from './components/AdminPinModal';
import { TelegramModal } from './components/TelegramModal';
import { Footer } from './components/Footer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AmbientSmokeBackground } from './components/AmbientSmokeBackground';
import { LivingBottomBubble } from './components/LivingBottomBubble';
import { FloatingNotepad } from './components/FloatingNotepad';
import { OfflineStatusIndicator } from './components/OfflineStatusIndicator';
import { detectAndApplyDeviceOptimizations } from './utils/deviceAdapter';
import { warmUpAllFolderDps } from './utils/imagePreloader';
import { playSound } from './utils/soundAndHaptics';
import { CheckCircle2, AlertCircle, Info, Palette } from 'lucide-react';

const FLUID_SPRING = { type: 'spring' as const, stiffness: 560, damping: 34, mass: 0.6 };

const MainAppContent: React.FC = () => {
  const {
    selectedSubjectId,
    setSelectedSubjectId,
    setSelectedSubFolderId,
    activePreviewMaterial,
    setActivePreviewMaterial,
    isAdmin,
    setIsAdmin,
    toasts,
    removeToast,
    authUser,
    authReady,
    deviceDecisionLoading,
    onboardingRequired,
    deviceKeyMismatch,
    uiMode,
    modeSwitchTransition,
    soundEnabled
  } = useStudy();

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [activeNavTab, setActiveNavTab] = useState<'explore' | 'live' | 'support'>('explore');
  const [isAdminPortalOpen, setIsAdminPortalOpen] = useState<boolean>(false);
  const [isAdminPinModalOpen, setIsAdminPinModalOpen] = useState<boolean>(false);

  useEffect(() => {
    detectAndApplyDeviceOptimizations();
    warmUpAllFolderDps();
    const stopBgOptimizer = initSilentBackgroundOptimizer(uiMode);

    const handleFirstUserInteraction = () => {
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
        window.dispatchEvent(new CustomEvent('open-notification-prompt'));
      }
      window.removeEventListener('click', handleFirstUserInteraction);
      window.removeEventListener('touchstart', handleFirstUserInteraction);
    };

    window.addEventListener('click', handleFirstUserInteraction, { once: true });
    window.addEventListener('touchstart', handleFirstUserInteraction, { once: true });

    return () => {
      window.removeEventListener('click', handleFirstUserInteraction);
      window.removeEventListener('touchstart', handleFirstUserInteraction);
      stopBgOptimizer();
    };
  }, []);

  // Global soft water drop sound on interactive button / folder clicks
  useEffect(() => {
    if (!soundEnabled || typeof window === 'undefined') return;
    const handleGlobalInteractiveClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      // Do not trigger Web Audio oscillator inside active video/media modals
      if (target.closest('[data-modal="true"]')) return;
      const interactive = target.closest(
        'button, a, [role="button"], .coloros-folder-card, .coloros17-note-card, .varom-os-note-card, .liquid-btn'
      );
      if (interactive) {
        playSound('water', true);
      }
    };
    window.addEventListener('click', handleGlobalInteractiveClick, { capture: true, passive: true });
    return () => {
      window.removeEventListener('click', handleGlobalInteractiveClick, { capture: true });
    };
  }, [soundEnabled]);

  useEffect(() => {
    const handleRemoteReset = () => {
      setActiveNavTab('explore');
      setIsAdminPortalOpen(false);
      setIsAdminPinModalOpen(false);
      setIsTelegramModalOpen(false);
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    };
    window.addEventListener('study-alpha-remote-reset', handleRemoteReset);
    return () => window.removeEventListener('study-alpha-remote-reset', handleRemoteReset);
  }, []);

  useEffect(() => {
    runSilentRuntimeOptimization({
      uiMode,
      activeMaterialType: activePreviewMaterial?.type || null
    }).catch(() => {});
  }, [uiMode, activePreviewMaterial?.id, activePreviewMaterial?.type]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [selectedSubjectId, isAdminPortalOpen, activeNavTab]);

  const handleNavTabChange = (tab: 'explore' | 'live' | 'support') => {
    setActiveNavTab(tab);
    setIsAdminPortalOpen(false);
    setSelectedSubjectId(null);
    setSelectedSubFolderId(null);
  };

  const [isTelegramModalOpen, setIsTelegramModalOpen] = useState<boolean>(() => {
    try {
      const welcomed = localStorage.getItem('study_alpha_telegram_welcomed');
      return !welcomed;
    } catch {
      return false;
    }
  });

  const handleTelegramClose = () => {
    setIsTelegramModalOpen(false);
    try {
      localStorage.setItem('study_alpha_telegram_welcomed', 'true');
    } catch {}
  };

  const handleOpenAdmin = () => {
    if (isAdmin) {
      setIsAdminPortalOpen(true);
      setIsAdminPinModalOpen(false);
      return;
    }
    if (!isAdminPortalOpen) {
      setIsAdminPinModalOpen(true);
    }
  };

  const viewKey =
    isAdminPortalOpen && isAdmin
      ? 'admin-portal'
      : selectedSubjectId
      ? `subject-${selectedSubjectId}`
      : activeNavTab;

  const initialBootPending = !authReady;

  if (isLoading || initialBootPending) {
    return (
      <AppLoadingScreen
        isReady={!initialBootPending}
        onComplete={() => setIsLoading(false)}
        onSkip={() => setIsLoading(false)}
      />
    );
  }

  if ((Boolean(authUser) && deviceDecisionLoading) || Boolean(deviceKeyMismatch)) {
    return <GoogleSignInGate />;
  }

  if (onboardingRequired) {
    return <WelcomeBootOnboarding />;
  }

  const isOldUi = uiMode === 'old';

  return (
    <div
      data-ui-mode={uiMode}
      className={`min-h-screen w-full font-sans antialiased flex flex-col selection:bg-sky-500 selection:text-white relative transition-colors duration-300 ${
        isOldUi
          ? 'old-ui-active bg-[#050811] text-slate-100'
          : 'varom-ui-active bg-[#ECF4FC] text-[#14171F]'
      }`}
    >
      {/* Static Backdrop */}
      <AmbientSmokeBackground subjectId={selectedSubjectId} />

      <div id="ambient-effects-root" className="fixed inset-0 pointer-events-none z-0 overflow-hidden" />

      <LiveNotificationPermissionPrompt
        onJoinLiveClass={() => {
          setActiveNavTab('live');
          setIsAdminPortalOpen(false);
          setSelectedSubjectId(null);
        }}
      />

      <OfflineStatusIndicator />

      {/* 100% Full-Screen Spring Viewport */}
      <div
        id="coloros-spring-viewport"
        className="relative z-10 flex-1 flex flex-col w-full min-h-screen"
      >
        <Header
          activeNavTab={activeNavTab}
          setActiveNavTab={handleNavTabChange}
          onOpenAdminPinModal={handleOpenAdmin}
        />

        <main
          id="main-content-area"
          style={{
            paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 2.5rem)'
          }}
          className="relative z-10 flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-5 min-w-0"
        >
          <motion.div
            key={viewKey}
            initial={isOldUi ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={isOldUi ? { opacity: 1 } : { opacity: 1, y: 0 }}
            transition={isOldUi ? { duration: 0.12, ease: 'linear' } : { duration: 0.18, ease: [0.2, 0, 0, 1] }}
            className="w-full"
          >
            {isAdminPortalOpen && isAdmin ? (
              <AdminPortalPage
                onSwitchToLiveMode={() => {
                  setIsAdminPortalOpen(false);
                }}
              />
            ) : selectedSubjectId ? (
              <SubjectMaterialsPage
                onBack={() => {
                  setSelectedSubjectId(null);
                  setSelectedSubFolderId(null);
                }}
                onOpenAdmin={handleOpenAdmin}
              />
            ) : activeNavTab === 'live' ? (
              <LiveClassroomHub />
            ) : activeNavTab === 'support' ? (
              <SupportPage />
            ) : (
              <HomePage
                onSelectSubject={(subId) => {
                  setSelectedSubjectId(subId);
                  setSelectedSubFolderId(null);
                  setIsAdminPortalOpen(false);
                }}
                onOpenAdmin={handleOpenAdmin}
              />
            )}
          </motion.div>
        </main>

        <Footer />
      </div>

      <LivingBottomBubble />
      <FloatingNotepad />
      <ModeSwitchWelcomeOverlay mode={modeSwitchTransition} />

      {activePreviewMaterial && (activePreviewMaterial.type === 'photo' || activePreviewMaterial.subFolderId === 'photos') ? (
        <StudyPhotoPreviewModal
          material={activePreviewMaterial}
          onClose={() => setActivePreviewMaterial(null)}
        />
      ) : activePreviewMaterial ? (
        <LecturePlayerModal
          material={activePreviewMaterial}
          onClose={() => setActivePreviewMaterial(null)}
        />
      ) : null}

      <AdminPinModal
        isOpen={isAdminPinModalOpen}
        onClose={() => setIsAdminPinModalOpen(false)}
        onSuccess={() => {
          setIsAdmin(true);
          setIsAdminPortalOpen(true);
        }}
      />

      <TelegramModal
        isOpen={isTelegramModalOpen}
        onClose={handleTelegramClose}
      />

      {/* Liquid Acrylic Toast Stack */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            onClick={() => removeToast(t.id)}
            className="pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-full liquid-acrylic-bar text-xs font-semibold text-[#14171F] dark:text-[#F2F4F8] animate-fadeIn transition cursor-pointer"
          >
            {t.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />}
            {t.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />}
            {t.type === 'theme' && <Palette className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />}
            {t.type === 'info' && <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

const AdaptiveMotionWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isLowEndDevice } = useMotionBlur();
  return <MotionConfig reducedMotion={isLowEndDevice ? 'always' : 'user'}>{children}</MotionConfig>;
};

export default function App() {
  return (
    <ErrorBoundary>
      <StudyProvider>
        <MotionBlurProvider>
          <AdaptiveMotionWrapper>
            <MainAppContent />
          </AdaptiveMotionWrapper>
        </MotionBlurProvider>
      </StudyProvider>
    </ErrorBoundary>
  );
}
