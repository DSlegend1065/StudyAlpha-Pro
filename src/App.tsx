import React, { useState, useEffect } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { StudyProvider, useStudy } from './context/StudyContext';
import { MotionBlurProvider, useMotionBlur } from './context/MotionBlurContext';
import {
  initSilentBackgroundOptimizer,
  runSilentRuntimeOptimization
} from './services/backgroundOptimizerService';
import {
  hasCourseProgressHistory,
  schedulePredictiveVideoPreload
} from './services/predictiveVideoPreloader';
import { Header } from './components/Header';
import { HomePage, BatchViewId } from './pages/HomePage';
import { AdminPortalPage } from './pages/AdminPortalPage';
import { SupportPage } from './pages/SupportPage';
import { LiveClassroomHub } from './components/LiveClassroomHub';
import { LiveNotificationPermissionPrompt } from './components/LiveNotificationPermissionPrompt';
import { LecturePlayerModal } from './components/LecturePlayerModal';
import { StudyPhotoPreviewModal } from './components/StudyPhotoPreviewModal';
import { AppLoadingScreen } from './components/AppLoadingScreen';
import { GoogleSignInGate } from './components/GoogleSignInGate';
import { WelcomeBootOnboarding } from './components/WelcomeBootOnboarding';
import { AdminPinModal } from './components/AdminPinModal';
import { TelegramModal } from './components/TelegramModal';
import { Footer } from './components/Footer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AmbientSmokeBackground } from './components/AmbientSmokeBackground';
import { LivingBottomBubble } from './components/LivingBottomBubble';
import { CustomCursorOverlay } from './components/CustomCursorOverlay';
import { FloatingNotepad } from './components/FloatingNotepad';
import { StudyMaterialMemeWidget } from './components/StudyMaterialMemeWidget';
import { OfflineStatusIndicator } from './components/OfflineStatusIndicator';
import {
  detectAndApplyDeviceOptimizations,
  initLiquidGlassRefractionTracker
} from './utils/deviceAdapter';
import { warmUpAllFolderDps } from './utils/imagePreloader';
import { playSound } from './utils/soundAndHaptics';
import { resetModalSavedScrollPosition } from './utils/useModalScrollLock';
import { CheckCircle2, AlertCircle, Info, Palette } from 'lucide-react';

const FLUID_SPRING = { type: 'spring' as const, stiffness: 560, damping: 34, mass: 0.6 };
const NAV_TREE_STORAGE_KEY = 'sapro_nav_tree_state_v1';
const NAV_SCROLL_STORAGE_KEY = 'sapro_nav_scroll_positions_v1';

interface CachedNavTreeState {
  activeNavTab?: 'explore' | 'live' | 'support';
  homeView?: BatchViewId;
  selectedSubjectId?: string | null;
  selectedSubFolderId?: string | null;
}

function readCachedNavTree(): CachedNavTreeState {
  try {
    const raw = sessionStorage.getItem(NAV_TREE_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as CachedNavTreeState;
  } catch {
    return {};
  }
}

function writeCachedNavTree(state: CachedNavTreeState): void {
  try {
    sessionStorage.setItem(NAV_TREE_STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

export function saveNavLevelScrollPosition(levelKey: string): void {
  try {
    const raw = sessionStorage.getItem(NAV_SCROLL_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    map[levelKey] = window.scrollY || 0;
    sessionStorage.setItem(NAV_SCROLL_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

export function restoreNavLevelScrollPosition(levelKey: string, fallbackTop = 0): void {
  try {
    const raw = sessionStorage.getItem(NAV_SCROLL_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    const savedY = typeof map[levelKey] === 'number' ? map[levelKey] : fallbackTop;
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: savedY, left: 0, behavior: 'instant' });
    });
  } catch {
    window.scrollTo({ top: fallbackTop, left: 0, behavior: 'instant' });
  }
}

const MainAppContent: React.FC = () => {
  const {
    studyMaterials,
    selectedSubjectId,
    setSelectedSubjectId,
    selectedSubFolderId,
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
    soundEnabled
  } = useStudy();

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const { isLowEndDevice } = useMotionBlur();
  const [activeNavTab, setActiveNavTab] = useState<'explore' | 'live' | 'support'>(() => {
    const cached = readCachedNavTree();
    return cached.activeNavTab || 'explore';
  });
  const [homeView, setHomeView] = useState<BatchViewId>(() => {
    const cached = readCachedNavTree();
    return cached.homeView || 'root';
  });
  const [isAdminPortalOpen, setIsAdminPortalOpen] = useState<boolean>(false);
  const [isAdminPinModalOpen, setIsAdminPinModalOpen] = useState<boolean>(false);
  const [preservePlayerFullscreen, setPreservePlayerFullscreen] = useState<boolean>(false);

  // Restore cached selectedSubjectId and selectedSubFolderId on initial mount
  useEffect(() => {
    const cached = readCachedNavTree();
    if (cached.selectedSubjectId) {
      setSelectedSubjectId(cached.selectedSubjectId);
    }
    if (cached.selectedSubFolderId) {
      setSelectedSubFolderId(cached.selectedSubFolderId);
    }
  }, []);

  // Persist navigation tree state in sessionStorage for instant 0ms restoration
  useEffect(() => {
    writeCachedNavTree({
      activeNavTab,
      homeView,
      selectedSubjectId,
      selectedSubFolderId
    });
  }, [activeNavTab, homeView, selectedSubjectId, selectedSubFolderId]);

  useEffect(() => {
    detectAndApplyDeviceOptimizations();
    warmUpAllFolderDps();
    const stopBgOptimizer = initSilentBackgroundOptimizer(uiMode);
    const stopGlassTracker = initLiquidGlassRefractionTracker();

    return () => {
      stopBgOptimizer();
      stopGlassTracker();
    };
  }, []);

  // Returning learners: gently pre-buffer the next 30 seconds of their highest-probability active course video on Home idle
  useEffect(() => {
    if (isLoading || activePreviewMaterial || selectedSubjectId || studyMaterials.length === 0) {
      return;
    }
    if (!hasCourseProgressHistory(studyMaterials)) return;
    const timer = window.setTimeout(() => {
      schedulePredictiveVideoPreload(
        {
          allMaterials: studyMaterials,
          maxCandidates: 1
        },
        300
      );
    }, 900);
    return () => {
      window.clearTimeout(timer);
    };
  }, [isLoading, activePreviewMaterial, selectedSubjectId, studyMaterials]);

  // Soft water-drop audio feedback in Varom UI only (zero visual touch tap ripples or contact flashes)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (uiMode === 'old') return;

    const handleGlobalInteractiveClick = (e: MouseEvent) => {
      if (!soundEnabled) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-modal="true"], [data-meme-widget="true"]')) return;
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
  }, [soundEnabled, uiMode]);

  useEffect(() => {
    const handleRemoteReset = () => {
      setActiveNavTab('explore');
      setHomeView('root');
      setSelectedSubjectId(null);
      setSelectedSubFolderId(null);
      setIsAdminPortalOpen(false);
      setIsAdminPinModalOpen(false);
      setIsTelegramModalOpen(false);
      resetModalSavedScrollPosition();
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
    resetModalSavedScrollPosition();
    if (isAdminPortalOpen || activeNavTab !== 'explore') {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
  }, [isAdminPortalOpen, activeNavTab]);

  const handleNavTabChange = (tab: 'explore' | 'live' | 'support') => {
    setActiveNavTab(tab);
    setHomeView('root');
    setIsAdminPortalOpen(false);
    setSelectedSubjectId(null);
    setSelectedSubFolderId(null);
  };

  const [isTelegramModalOpen, setIsTelegramModalOpen] = useState<boolean>(false);

  useEffect(() => {
    if (isLoading || !authReady || onboardingRequired || deviceDecisionLoading || deviceKeyMismatch) {
      return;
    }
    try {
      if (localStorage.getItem('study_alpha_telegram_welcomed') === 'true') {
        return;
      }
    } catch {}
    const timer = window.setTimeout(() => {
      setIsTelegramModalOpen(true);
    }, 850);
    return () => window.clearTimeout(timer);
  }, [isLoading, authReady, onboardingRequired, deviceDecisionLoading, deviceKeyMismatch]);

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
      : activeNavTab;

  const initialBootPending = !authReady;

  if (onboardingRequired && !deviceDecisionLoading && !deviceKeyMismatch) {
    return <WelcomeBootOnboarding />;
  }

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
  const isSudharshanUi = uiMode === 'sudharshan';

  return (
    <div
      data-ui-mode={uiMode}
      className={`min-h-screen w-full antialiased flex flex-col relative ${
        isOldUi
          ? 'old-ui-active font-sans bg-[#020504] text-white selection:bg-emerald-500/30 selection:text-emerald-200'
          : isSudharshanUi
          ? 'sudharshan-ui-active font-sans bg-[#050507] text-[#FAFAFA] selection:bg-amber-500/30 selection:text-amber-200 transition-colors duration-300'
          : 'varom-ui-active font-sans bg-[#ECF4FC] text-[#14171F] selection:bg-sky-500 selection:text-white transition-colors duration-300'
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
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${uiMode}-${viewKey}`}
              initial={{ opacity: 0, y: 14, scale: 0.986 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.992 }}
              transition={{
                duration: 0.24,
                ease: [0.22, 1, 0.36, 1]
              }}
              style={{ willChange: 'transform, opacity' }}
              className="w-full"
            >
              {isAdminPortalOpen && isAdmin ? (
                <AdminPortalPage
                  onSwitchToLiveMode={() => {
                    setIsAdminPortalOpen(false);
                  }}
                />
              ) : activeNavTab === 'live' ? (
                <LiveClassroomHub />
              ) : activeNavTab === 'support' ? (
                <SupportPage />
              ) : (
                <HomePage
                  currentView={homeView}
                  onViewChange={setHomeView}
                  onSelectSubject={(subId) => {
                    setSelectedSubjectId(subId);
                    setSelectedSubFolderId(null);
                    setIsAdminPortalOpen(false);
                  }}
                  onOpenAdmin={handleOpenAdmin}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        <Footer />
      </div>

      <LivingBottomBubble />
      {!isOldUi && <CustomCursorOverlay />}
      <FloatingNotepad />
      <StudyMaterialMemeWidget />

      {activePreviewMaterial &&
      (activePreviewMaterial.type === 'photo' || activePreviewMaterial.subFolderId === 'photos') ? (
        <StudyPhotoPreviewModal
          key={`photo-${activePreviewMaterial.id}`}
          material={activePreviewMaterial}
          onClose={() => setActivePreviewMaterial(null)}
        />
      ) : activePreviewMaterial ? (
        <LecturePlayerModal
          key={`doc-${activePreviewMaterial.id}`}
          material={activePreviewMaterial}
          initialFullscreen={preservePlayerFullscreen}
          onSelectMaterial={(nextMat, keepFs) => {
            setPreservePlayerFullscreen(Boolean(keepFs));
            setActivePreviewMaterial(nextMat);
          }}
          onClose={() => {
            setPreservePlayerFullscreen(false);
            setActivePreviewMaterial(null);
          }}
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

      {/* Toast Stack */}
      <div className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+5.5rem)] sm:bottom-24 left-3 right-3 sm:left-auto sm:right-5 z-50 flex flex-col items-center sm:items-end gap-2 sm:max-w-sm pointer-events-none">
        <AnimatePresence mode="popLayout">
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 18, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.94 }}
              transition={FLUID_SPRING}
              whileTap={{ scale: 0.97 }}
              onClick={() => removeToast(t.id)}
              className={
                isOldUi
                  ? 'pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-[#111111] border border-emerald-500/45 text-xs font-bold text-zinc-100 shadow-[0_12px_32px_rgba(0,0,0,0.85)] cursor-pointer'
                  : isSudharshanUi
                  ? 'pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-[#0E1015] border border-amber-500/35 shadow-2xl text-xs font-semibold text-[#FAFAFA] cursor-pointer'
                  : 'pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-full liquid-acrylic-strong text-xs font-semibold text-[#14171F] shadow-lg cursor-pointer'
              }
            >
              {isOldUi ? (
                <>
                  {t.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : t.type === 'error' ? (
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  ) : (
                    <Info className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                </>
              ) : (
                <>
                  {t.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                  {t.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />}
                  {t.type === 'theme' && <Palette className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />}
                  {t.type === 'info' && <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />}
                </>
              )}
              <span>{t.message}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
};

const AdaptiveMotionWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <MotionConfig
      reducedMotion="user"
      transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.68 }}
    >
      {children}
    </MotionConfig>
  );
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
