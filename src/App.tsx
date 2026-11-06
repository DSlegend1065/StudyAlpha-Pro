import React, { useState, useEffect } from 'react';
import { StudyProvider, useStudy } from './context/StudyContext';
import { MotionBlurProvider } from './context/MotionBlurContext';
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
import { FolderLoadingScreen } from './components/FolderLoadingScreen';
import { AdminPinModal } from './components/AdminPinModal';
import { TelegramModal } from './components/TelegramModal';
import { Footer } from './components/Footer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AmbientSmokeBackground } from './components/AmbientSmokeBackground';
import { LivingBottomBubble } from './components/LivingBottomBubble';
import { OfflineStatusIndicator } from './components/OfflineStatusIndicator';
import { detectAndApplyDeviceOptimizations } from './utils/deviceAdapter';
import { CheckCircle2, AlertCircle, Info, Palette } from 'lucide-react';

const MainAppContent: React.FC = () => {
  const {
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
    isFolderLoading,
    setIsFolderLoading
  } = useStudy();

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [activeNavTab, setActiveNavTab] = useState<'explore' | 'live' | 'support'>('explore');
  const [isAdminPortalOpen, setIsAdminPortalOpen] = useState<boolean>(false);
  const [isAdminPinModalOpen, setIsAdminPinModalOpen] = useState<boolean>(false);

  useEffect(() => {
    detectAndApplyDeviceOptimizations();

    // Global DOM Shield: forcibly control the layout of modals and video wrappers at the DOM level
    const styleId = 'global-dom-shield';
    if (!document.getElementById(styleId)) {
      const style = document.createElement('style');
      style.id = styleId;
      style.innerHTML = `
/* Force global centering and prevent vertical stretching on modals */
body.modal-open {
  overflow: hidden !important;
}

.study-modal-overlay, .modal-backdrop {
  position: fixed !important;
  top: 0 !important;
  left: 0 !important;
  width: 100vw !important;
  height: 100dvh !important;
  z-index: 2147483647 !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  background-color: rgba(5, 12, 34, 0.92) !important;
  backdrop-filter: blur(24px) !important;
  -webkit-backdrop-filter: blur(24px) !important;
  overflow: hidden !important;
  box-sizing: border-box !important;
}

/* Normal Compact Mode */
.study-modal-box:not([data-fullscreen="true"]),
.study-modal-box[data-fullscreen="false"] {
  position: relative !important;
  width: 94vw !important;
  max-width: 760px !important;
  margin: auto !important;
  display: flex !important;
  flex-direction: column !important;
  border-radius: 20px !important;
  overflow: hidden !important;
  background-color: #0b1120 !important;
  border: 2px solid rgba(0, 242, 254, 0.75) !important;
  box-shadow: 0 0 45px rgba(0, 242, 254, 0.45) !important;
}

.study-modal-box:not([data-fullscreen="true"]) .study-video-wrapper,
.study-modal-box[data-fullscreen="false"] .study-video-wrapper {
  position: relative !important;
  width: 100% !important;
  aspect-ratio: 16 / 9 !important;
  height: auto !important;
  max-height: 65vh !important;
  background-color: #000 !important;
  overflow: hidden !important;
}

.study-modal-box:not([data-fullscreen="true"]) .study-pdf-wrapper,
.study-modal-box[data-fullscreen="false"] .study-pdf-wrapper {
  position: relative !important;
  width: 100% !important;
  height: 72vh !important;
  min-height: 440px !important;
  max-height: 78vh !important;
  background-color: #0f172a !important;
  overflow: hidden !important;
}

/* Fullscreen Mode - Full Screen Expansion */
.study-modal-box[data-fullscreen="true"] {
  position: fixed !important;
  top: 0 !important;
  left: 0 !important;
  width: 100vw !important;
  height: 100dvh !important;
  max-width: 100vw !important;
  max-height: 100dvh !important;
  margin: 0 !important;
  padding: 0 !important;
  border-radius: 0 !important;
  border: none !important;
  box-shadow: none !important;
  display: flex !important;
  flex-direction: column !important;
  background-color: #000000 !important;
  z-index: 2147483647 !important;
}

.study-modal-box[data-fullscreen="true"] .study-video-wrapper,
.study-modal-box[data-fullscreen="true"] [data-video-wrapper="true"] {
  position: relative !important;
  width: 100% !important;
  height: calc(100dvh - 98px) !important;
  max-height: none !important;
  aspect-ratio: auto !important;
  flex: 1 1 auto !important;
  background-color: #000000 !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  overflow: hidden !important;
}

.study-modal-box[data-fullscreen="true"] .study-pdf-wrapper,
.study-modal-box[data-fullscreen="true"] [data-pdf-wrapper="true"] {
  position: relative !important;
  width: 100vw !important;
  height: calc(100dvh - 98px) !important;
  min-height: calc(100dvh - 98px) !important;
  max-height: none !important;
  flex: 1 1 auto !important;
  background-color: #0f172a !important;
  overflow: hidden !important;
}

.study-video-wrapper iframe,
.study-video-wrapper video,
.study-pdf-wrapper iframe,
[data-pdf-wrapper="true"] iframe {
  position: absolute !important;
  top: 0 !important;
  left: 0 !important;
  width: 100% !important;
  height: 100% !important;
  border: none !important;
}
`;
      document.head.appendChild(style);
    }

    // Proactively trigger notification prompt modal on first user interaction if permission is default
    const handleFirstUserInteraction = () => {
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
        window.dispatchEvent(new CustomEvent('open-notification-prompt'));
      }
      window.removeEventListener('click', handleFirstUserInteraction);
      window.removeEventListener('touchstart', handleFirstUserInteraction);
    };

    window.addEventListener('click', handleFirstUserInteraction, { once: true });
    window.addEventListener('touchstart', handleFirstUserInteraction, { once: true });
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [selectedSubjectId, selectedSubFolderId, isAdminPortalOpen, activeNavTab]);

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
    } else {
      setIsAdminPinModalOpen(true);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#050811] text-white font-sans antialiased flex flex-col selection:bg-cyan-400 selection:text-slate-950 relative">
      {/* Native Dynamic Ambient Smoke Blur Background */}
      <AmbientSmokeBackground subjectId={selectedSubjectId} />

      {/* Full-screen Ambient Effects Portal Root (Escapes all parent container bounds & transform contexts) */}
      <div id="ambient-effects-root" className="fixed inset-0 pointer-events-none z-0 overflow-hidden" />

      {/* Rotation Loading Animation Screen on App Entry */}
      {isLoading && (
        <AppLoadingScreen
          onComplete={() => setIsLoading(false)}
          onSkip={() => setIsLoading(false)}
        />
      )}

      {/* Device Live Class Real-time Notification Banner & Permission Prompt */}
      <LiveNotificationPermissionPrompt
        onJoinLiveClass={() => {
          setActiveNavTab('live');
          setIsAdminPortalOpen(false);
          setSelectedSubjectId(null);
        }}
      />

      {/* Subtle Offline Status Indicator (Appears ONLY when user goes offline) */}
      <OfflineStatusIndicator />

      {/* Top Header with Dynamic Color Shift and Non-Overlapping Mobile Rows */}
      <Header
        activeNavTab={activeNavTab}
        setActiveNavTab={handleNavTabChange}
        onOpenAdminPinModal={handleOpenAdmin}
      />

      {/* Main Content Area with Clean Responsive Padding and Native Slide Animation */}
      <main
        id="main-content-area"
        style={{
          paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 2rem)'
        }}
        className="relative z-10 flex-1 w-full max-w-7xl mx-auto p-3 sm:p-6 lg:p-8 min-w-0 transition-opacity duration-300"
      >
        {isAdminPortalOpen ? (
          <div key="admin-portal" className="w-full animate-blur-transition animate-os-morph">
            <AdminPortalPage onSwitchToLiveMode={() => setIsAdminPortalOpen(false)} />
          </div>
        ) : selectedSubjectId ? (
          <div key={`subject-${selectedSubjectId}`} className={`w-full animate-blur-transition animate-os-morph ${selectedSubjectId === 'exclusive_content' ? 'animate-spring-balance' : ''}`}>
            <SubjectMaterialsPage
              onBack={() => {
                setSelectedSubjectId(null);
                setSelectedSubFolderId(null);
              }}
              onOpenAdmin={handleOpenAdmin}
            />
          </div>
        ) : activeNavTab === 'live' ? (
          <div key="live-classes-hub" className="w-full animate-blur-transition animate-os-morph">
            <LiveClassroomHub />
          </div>
        ) : (
          <div
            key={activeNavTab}
            className={`w-full animate-blur-transition animate-os-morph ${
              activeNavTab === 'support' ? 'animate-slide-to-support' : 'animate-slide-to-explore'
            }`}
          >
            {activeNavTab === 'support' ? (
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
          </div>
        )}
      </main>

      {/* Footer */}
      <Footer />

      {/* OriginOS & ColorOS Living Bottom Wobble */}
      <LivingBottomBubble />

      {/* Active Video / Lecture / Notes / Photos Modal */}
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

      {/* Admin Security PIN Modal */}
      <AdminPinModal
        isOpen={isAdminPinModalOpen}
        onClose={() => setIsAdminPinModalOpen(false)}
        onSuccess={() => {
          setIsAdmin(true);
          setIsAdminPortalOpen(true);
        }}
      />

      {/* Telegram Community Welcome Modal */}
      <TelegramModal
        isOpen={isTelegramModalOpen}
        onClose={handleTelegramClose}
      />


      {/* Toast Notifications */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            onClick={() => removeToast(t.id)}
            className="pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-[#090d1e]/95 border border-white/15 text-xs text-white shadow-2xl backdrop-blur-md animate-fadeIn transition cursor-pointer"
          >
            {t.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
            {t.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />}
            {t.type === 'theme' && <Palette className="w-4 h-4 text-amber-400 shrink-0" />}
            {t.type === 'info' && <Info className="w-4 h-4 text-cyan-400 shrink-0" />}
            <span className="font-bold">{t.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <StudyProvider>
        <MotionBlurProvider>
          <MainAppContent />
        </MotionBlurProvider>
      </StudyProvider>
    </ErrorBoundary>
  );
}
