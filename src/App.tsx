import React, { useState, useEffect, useRef } from 'react';
import { MotionConfig } from 'framer-motion';
import { StudyProvider, useStudy } from './context/StudyContext';
import { MotionBlurProvider, emitCrispBlurTransition } from './context/MotionBlurContext';
import {
  initSilentBackgroundOptimizer,
  runSilentRuntimeOptimization
} from './services/backgroundOptimizerService';
import {
  hasCourseProgressHistory,
  schedulePredictiveVideoPreload
} from './services/predictiveVideoPreloader';
import { Header, MainNavTab } from './components/Header';
import { HomePage, BatchViewId } from './pages/HomePage';
import { AdminPortalPage } from './pages/AdminPortalPage';
import { SupportPage } from './pages/SupportPage';
import { StudentAiChatPage } from './pages/StudentAiChatPage';
import { LecturePlayerModal } from './components/LecturePlayerModal';
import { StudyPhotoPreviewModal } from './components/StudyPhotoPreviewModal';
import { AppLoadingScreen } from './components/AppLoadingScreen';
import { WelcomeBootOnboarding, ModeSwitchWelcomeOverlay } from './components/WelcomeBootOnboarding';
import { AdminPinModal } from './components/AdminPinModal';
import { LightsOutOverlay } from './components/LightsOutOverlay';
import { TelegramModal } from './components/TelegramModal';
import { Footer } from './components/Footer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AmbientSmokeBackground } from './components/AmbientSmokeBackground';
import { LivingBottomBubble } from './components/LivingBottomBubble';
import { StudyMaterialMemeWidget } from './components/StudyMaterialMemeWidget';
import { OfflineStatusIndicator } from './components/OfflineStatusIndicator';
import {
  detectAndApplyDeviceOptimizations,
  initLiquidGlassRefractionTracker
} from './utils/deviceAdapter';
import { warmUpAllFolderDps } from './utils/imagePreloader';
import { playSound } from './utils/soundAndHaptics';
import { resetModalSavedScrollPosition } from './utils/useModalScrollLock';
import { PowerOff, ShieldCheck } from 'lucide-react';
import { AppToastStack } from './components/AppToastStack';
const NAV_TREE_STORAGE_KEY = 'sapro_nav_tree_state_v1';
const NAV_SCROLL_STORAGE_KEY = 'sapro_nav_scroll_positions_v1';

interface CachedNavTreeState {
  activeNavTab?: MainNavTab;
  homeView?: BatchViewId;
  selectedSubjectId?: string | null;
  selectedSubFolderId?: string | null;
}

function readCachedNavTree(): CachedNavTreeState {
  try {
    const raw = sessionStorage.getItem(NAV_TREE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as CachedNavTreeState;
    const rawView = (parsed.homeView || '').toLowerCase();
    const rawSub = (parsed.selectedSubjectId || '').toLowerCase();
    if (rawView === 'udaan_10' || rawSub.startsWith('udaan_')) {
      return {
        ...parsed,
        homeView: 'pw',
        selectedSubjectId: null,
        selectedSubFolderId: null
      };
    }
    return parsed;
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
    authReady,
    onboardingRequired,
    uiMode,
    modeSwitchTransition,
    modeSwitchRequiresContinue,
    clearModeSwitchTransition,
    soundEnabled,
    lightsOutEnabled,
    setLightsOutEnabled,
    showToast
  } = useStudy();

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [sessionWelcomeDone, setSessionWelcomeDone] = useState<boolean>(false);
  const hasShownStartupIntroRef = useRef<boolean>(false);
  const [activeNavTab, setActiveNavTab] = useState<MainNavTab>(() => {
    const cached = readCachedNavTree();
    const savedTab = cached.activeNavTab as string | undefined;
    if (savedTab === 'support' || savedTab === 'ai_chat') {
      return savedTab;
    }
    return 'explore';
  });
  const [homeView, setHomeView] = useState<BatchViewId>(() => {
    const cached = readCachedNavTree();
    return cached.homeView || 'root';
  });
  const [isAdminPortalOpen, setIsAdminPortalOpen] = useState<boolean>(false);
  const [isAdminPinModalOpen, setIsAdminPinModalOpen] = useState<boolean>(false);
  const [preservePlayerFullscreen, setPreservePlayerFullscreen] = useState<boolean>(false);
  const [homeEnterPulse, setHomeEnterPulse] = useState<number>(0);
  const prevModeSwitchRef = useRef<typeof modeSwitchTransition>(modeSwitchTransition);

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

  useEffect(() => {
    if (onboardingRequired) {
      hasShownStartupIntroRef.current = true;
      setIsLoading(false);
    }
  }, [onboardingRequired]);

  useEffect(() => {
    if (modeSwitchTransition) {
      hasShownStartupIntroRef.current = true;
      setIsLoading(false);
    } else if (prevModeSwitchRef.current && !modeSwitchTransition) {
      setHomeEnterPulse((n) => n + 1);
    }
    prevModeSwitchRef.current = modeSwitchTransition;
  }, [modeSwitchTransition]);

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
      activeMaterialType: null
    }).catch(() => {});
  }, [uiMode]);

  useEffect(() => {
    resetModalSavedScrollPosition();
    if (isAdminPortalOpen || activeNavTab !== 'explore') {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
  }, [isAdminPortalOpen, activeNavTab]);

  const handleNavTabChange = (tab: MainNavTab) => {
    emitCrispBlurTransition('crisp');
    setActiveNavTab(tab);
    setHomeView('root');
    setIsAdminPortalOpen(false);
    setSelectedSubjectId(null);
    setSelectedSubFolderId(null);
  };

  const [isTelegramModalOpen, setIsTelegramModalOpen] = useState<boolean>(false);
  const [telegramLoginEpoch, setTelegramLoginEpoch] = useState<number>(0);
  const hasShownTelegramPopupRef = useRef<boolean>(false);

  useEffect(() => {
    const handleUserLoggedIn = () => {
      hasShownTelegramPopupRef.current = false;
      try {
        localStorage.removeItem('study_alpha_telegram_welcomed');
      } catch {}
      setTelegramLoginEpoch((n) => n + 1);
    };
    window.addEventListener('study-alpha-user-logged-in', handleUserLoggedIn);
    return () => {
      window.removeEventListener('study-alpha-user-logged-in', handleUserLoggedIn);
    };
  }, []);

  useEffect(() => {
    if (lightsOutEnabled && !isAdmin) {
      setActivePreviewMaterial(null);
      setIsTelegramModalOpen(false);
      setIsAdminPortalOpen(false);
    }
  }, [lightsOutEnabled, isAdmin, setActivePreviewMaterial]);

  useEffect(() => {
    if (
      isLoading ||
      !authReady ||
      onboardingRequired ||
      Boolean(modeSwitchTransition) ||
      (lightsOutEnabled && !isAdmin)
    ) {
      return;
    }
    if (hasShownTelegramPopupRef.current) {
      return;
    }
    try {
      if (localStorage.getItem('study_alpha_telegram_welcomed') === 'true') {
        hasShownTelegramPopupRef.current = true;
        return;
      }
    } catch {}
    const timer = window.setTimeout(() => {
      hasShownTelegramPopupRef.current = true;
      try {
        localStorage.setItem('study_alpha_telegram_welcomed', 'true');
      } catch {}
      setIsTelegramModalOpen(true);
    }, 850);
    return () => window.clearTimeout(timer);
  }, [
    isLoading,
    authReady,
    onboardingRequired,
    modeSwitchTransition,
    telegramLoginEpoch,
    lightsOutEnabled,
    isAdmin
  ]);

  const handleTelegramClose = () => {
    setIsTelegramModalOpen(false);
    hasShownTelegramPopupRef.current = true;
    try {
      localStorage.setItem('study_alpha_telegram_welcomed', 'true');
    } catch {}
  };

  const handleOpenAdmin = () => {
    if (isAdmin) {
      emitCrispBlurTransition('crisp');
      setIsAdminPortalOpen(true);
      setIsAdminPinModalOpen(false);
      return;
    }
    if (!isAdminPortalOpen) {
      emitCrispBlurTransition('micro');
      setIsAdminPinModalOpen(true);
    }
  };

  const viewKey =
    isAdminPortalOpen && isAdmin
      ? 'admin-portal'
      : activeNavTab;

  const initialBootPending = !authReady;

  const handleSplashFinished = () => {
    hasShownStartupIntroRef.current = true;
    setIsLoading(false);
    setHomeEnterPulse((n) => n + 1);
  };

  const showLightsOutLock = lightsOutEnabled && !isAdmin;
  const showOnboardingScreen =
    !showLightsOutLock &&
    (onboardingRequired || !sessionWelcomeDone) &&
    !(isAdmin && isAdminPortalOpen);
  const showSplashOverlay =
    !showLightsOutLock &&
    !showOnboardingScreen &&
    (isLoading || initialBootPending) &&
    !(isAdmin && isAdminPortalOpen);

  const persistentIntroOverlay = (
    <ModeSwitchWelcomeOverlay
      mode={modeSwitchTransition}
      requireContinue={modeSwitchRequiresContinue}
      onDismiss={clearModeSwitchTransition}
    />
  );

  if (showLightsOutLock) {
    return (
      <>
        <div
          data-ui-mode={uiMode}
          className={`min-h-screen w-full bg-[#05060A] ${
            uiMode === 'old'
              ? 'old-ui-active'
              : uiMode === 'sudharshan'
              ? 'sudharshan-ui-active dark'
              : 'varom-ui-active'
          }`}
        >
          <LightsOutOverlay onOpenAdminPin={() => setIsAdminPinModalOpen(true)} />
          <AdminPinModal
            isOpen={isAdminPinModalOpen}
            onClose={() => setIsAdminPinModalOpen(false)}
            onSuccess={() => {
              setIsAdmin(true);
              setIsAdminPortalOpen(true);
              setIsAdminPinModalOpen(false);
              setIsLoading(false);
            }}
          />
          <AppToastStack
            toasts={toasts}
            isOldUi={uiMode === 'old'}
            onDismiss={removeToast}
          />
        </div>
        {persistentIntroOverlay}
      </>
    );
  }

  if (showOnboardingScreen) {
    return (
      <>
        <WelcomeBootOnboarding
          onComplete={() => {
            hasShownStartupIntroRef.current = true;
            setSessionWelcomeDone(true);
            setIsLoading(false);
            setHomeEnterPulse((n) => n + 1);
          }}
        />
        {persistentIntroOverlay}
      </>
    );
  }



  const isOldUi = uiMode === 'old';
  const ntSubjectSet = new Set([
    'next_chapter_talks',
    'marathon',
    'hindi',
    'english',
    'it_ai_doubt_test',
    'nt_test',
    'ai',
    'it',
    'science',
    'physics',
    'chemistry',
    'biology',
    'math',
    'sst',
    'sanskrit'
  ]);
  const selSubLower = (selectedSubjectId || '').toLowerCase();
  const isNextToppersViewportActive =
    !(isAdminPortalOpen && isAdmin) &&
    activeNavTab === 'explore' &&
    (homeView === 'next_toppers' ||
      homeView === 'aarambh' ||
      homeView === 'abhay_26' ||
      (homeView === 'root' &&
        Boolean(
          selectedSubjectId &&
            (ntSubjectSet.has(selSubLower) ||
              selSubLower.startsWith('abhay_') ||
              selSubLower.startsWith('aarambh_') ||
              selSubLower.startsWith('next_toppers'))
        )));

  const hideTopHeader =
    (activeNavTab === 'ai_chat' && !(isAdminPortalOpen && isAdmin)) ||
    isNextToppersViewportActive;

  return (
    <>
      <div
        data-ui-mode={uiMode}
        className={`min-h-screen w-full antialiased flex flex-col relative font-sans transition-colors duration-300 ${
          isOldUi
            ? `old-ui-active dark ${
                isNextToppersViewportActive
                  ? 'bg-[#0B0F17] text-slate-100 selection:bg-emerald-500/30 selection:text-emerald-200'
                  : 'bg-[#0B0F17] text-slate-100 selection:bg-sky-500/30 selection:text-sky-100'
              }`
            : `varom-ui-active ${
                isNextToppersViewportActive
                  ? 'bg-[#F4F6F9] text-[#0F172A] selection:bg-emerald-500/20 selection:text-emerald-950'
                  : 'bg-[#F5F7FA] text-[#111827] selection:bg-blue-500/20 selection:text-blue-900'
              }`
        }`}
      >
      {/* Static Backdrop */}
      <AmbientSmokeBackground
        subjectId={selectedSubjectId}
        isNextToppersActive={isNextToppersViewportActive}
      />

      <div id="ambient-effects-root" className="fixed inset-0 pointer-events-none z-0 overflow-hidden" />

      <OfflineStatusIndicator />

      {/* 100% Full-Screen Spring Viewport */}
      <div
        id="coloros-spring-viewport"
        className="relative z-10 flex-1 flex flex-col w-full min-h-screen"
      >
        {!hideTopHeader && (
          <Header
            activeNavTab={activeNavTab}
            setActiveNavTab={handleNavTabChange}
            onOpenAdminPinModal={handleOpenAdmin}
          />
        )}

        {lightsOutEnabled && isAdmin && !isAdminPortalOpen && (
          <div className="relative z-20 w-full bg-rose-600/95 text-white border-b border-rose-400/35 px-3 py-2 shadow-md">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
              <div className="flex items-center gap-2">
                <PowerOff className="w-4 h-4 shrink-0" />
                <span>Lights Out is ON — Website is shut down for all users. Only Admins can access right now.</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsAdminPortalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 hover:bg-white/25 text-white font-bold transition cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Admin Portal</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await setLightsOutEnabled(false);
                    if (res.ok && res.syncedCloud) {
                      showToast('Lights Out is OFF — Website is now live for all users.', 'success');
                    } else {
                      showToast(res.error || 'Could not sync Lights Out to cloud.', 'error');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white text-rose-700 hover:bg-rose-50 font-extrabold transition cursor-pointer"
                >
                  <span>Turn Off Lights Out</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <main
          id="main-content-area"
          style={{
            paddingTop: isNextToppersViewportActive
              ? 'calc(env(safe-area-inset-top, 0px) + 0.75rem)'
              : undefined,
            paddingBottom:
              activeNavTab === 'ai_chat' && !(isAdminPortalOpen && isAdmin)
                ? '0px'
                : 'calc(env(safe-area-inset-bottom, 0px) + 2.5rem)'
          }}
          className={
            activeNavTab === 'ai_chat' && !(isAdminPortalOpen && isAdmin)
              ? 'relative z-10 flex-1 flex flex-col w-full min-h-0 min-w-0 px-0 pt-0'
              : isNextToppersViewportActive
              ? 'relative z-10 flex-1 w-full min-h-[65dvh] max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-5 min-w-0'
              : 'relative z-10 flex-1 w-full min-h-[65dvh] max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-2 sm:pt-3 min-w-0'
          }
        >
          <div
            key={`${uiMode}-${viewKey}-${homeEnterPulse}`}
            className={`${
              viewKey === 'explore' && homeEnterPulse > 0
                ? 'sapro-home-enter-blur'
                : 'sapro-crisp-blur-in'
            } ${
              activeNavTab === 'ai_chat' && !(isAdminPortalOpen && isAdmin)
                ? 'w-full flex-1 flex flex-col min-h-0'
                : 'w-full'
            }`}
          >
            {isAdminPortalOpen && isAdmin ? (
              <AdminPortalPage
                onSwitchToLiveMode={() => {
                  emitCrispBlurTransition('home');
                  setIsAdminPortalOpen(false);
                  setHomeEnterPulse((n) => n + 1);
                }}
              />
            ) : activeNavTab === 'support' ? (
              <SupportPage />
            ) : activeNavTab === 'ai_chat' ? (
              <StudentAiChatPage onExitAiMode={() => handleNavTabChange('explore')} />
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
          </div>
        </main>

        {!(activeNavTab === 'ai_chat' && !(isAdminPortalOpen && isAdmin)) && (
          <Footer forceDarkCanvas={false} />
        )}
      </div>

      {!(activeNavTab === 'ai_chat' && !(isAdminPortalOpen && isAdmin)) && (
        <>
          <LivingBottomBubble />
          <StudyMaterialMemeWidget />
        </>
      )}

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
            emitCrispBlurTransition('micro');
            setPreservePlayerFullscreen(Boolean(keepFs));
            setActivePreviewMaterial(nextMat);
          }}
          onClose={() => {
            emitCrispBlurTransition('micro');
            setPreservePlayerFullscreen(false);
            setActivePreviewMaterial(null);
          }}
        />
      ) : null}

      <AdminPinModal
        isOpen={isAdminPinModalOpen}
        onClose={() => setIsAdminPinModalOpen(false)}
        onSuccess={() => {
          emitCrispBlurTransition('crisp');
          setIsAdmin(true);
          setIsAdminPortalOpen(true);
        }}
      />

      <TelegramModal
        isOpen={isTelegramModalOpen}
        onClose={handleTelegramClose}
      />

      <AppToastStack
        toasts={toasts}
        isOldUi={isOldUi}
        onDismiss={removeToast}
      />

        {showSplashOverlay && (
          <AppLoadingScreen
            isReady={!initialBootPending}
            onComplete={handleSplashFinished}
            onSkip={handleSplashFinished}
          />
        )}
      </div>
      {persistentIntroOverlay}
    </>
  );
};

const AdaptiveMotionWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <MotionConfig
      reducedMotion="user"
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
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
