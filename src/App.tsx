import React, { useState, useEffect } from 'react';
import { StudyProvider, useStudy } from './context/StudyContext';
import { MotionBlurProvider } from './context/MotionBlurContext';
import { Header } from './components/Header';
import { HomePage } from './pages/HomePage';
import { SubjectMaterialsPage } from './pages/SubjectMaterialsPage';
import { AdminPortalPage } from './pages/AdminPortalPage';
import { SupportPage } from './pages/SupportPage';
import { LecturePlayerModal } from './components/LecturePlayerModal';
import { AppLoadingScreen } from './components/AppLoadingScreen';
import { AdminPinModal } from './components/AdminPinModal';
import { TelegramModal } from './components/TelegramModal';
import { Footer } from './components/Footer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AmbientSmokeBackground } from './components/AmbientSmokeBackground';
import { CheckCircle2, AlertCircle, Info, Palette } from 'lucide-react';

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
    removeToast
  } = useStudy();

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [activeNavTab, setActiveNavTab] = useState<'explore' | 'support'>('explore');
  const [isAdminPortalOpen, setIsAdminPortalOpen] = useState<boolean>(false);
  const [isAdminPinModalOpen, setIsAdminPinModalOpen] = useState<boolean>(false);

  const handleNavTabChange = (tab: 'explore' | 'support') => {
    setActiveNavTab(tab);
    setIsAdminPortalOpen(false);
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
      {/* Rotation Loading Animation Screen on App Entry */}
      {isLoading && (
        <AppLoadingScreen
          onComplete={() => setIsLoading(false)}
          onSkip={() => setIsLoading(false)}
        />
      )}

      {/* Top Header with Dynamic Color Shift and Non-Overlapping Mobile Rows */}
      <Header
        activeNavTab={activeNavTab}
        setActiveNavTab={handleNavTabChange}
        onOpenAdminPinModal={handleOpenAdmin}
      />

      {/* Main Content Area with Clean Responsive Padding and Native Slide Animation */}
      <main className="relative z-10 flex-1 w-full max-w-7xl mx-auto p-3 sm:p-6 lg:p-8 min-w-0 overflow-x-hidden">
        {isAdminPortalOpen ? (
          <AdminPortalPage onSwitchToLiveMode={() => setIsAdminPortalOpen(false)} />
        ) : selectedSubjectId ? (
          <SubjectMaterialsPage
            onBack={() => {
              setSelectedSubjectId(null);
              setSelectedSubFolderId(null);
            }}
            onOpenAdmin={handleOpenAdmin}
          />
        ) : (
          <div
            key={activeNavTab}
            className={`w-full ${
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

      {/* Active Video / Lecture / Notes Modal with Landscape Orientation Lock in Lectures */}
      {activePreviewMaterial && (
        <LecturePlayerModal
          material={activePreviewMaterial}
          onClose={() => setActivePreviewMaterial(null)}
        />
      )}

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
