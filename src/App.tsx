import React, { useState } from 'react';
import { StudyProvider, useStudy } from './context/StudyContext';
import { Header } from './components/Header';
import { SubjectMaterialsPage } from './pages/SubjectMaterialsPage';
import { AdminPortalPage } from './pages/AdminPortalPage';
import { LecturePlayerModal } from './components/LecturePlayerModal';
import { AppLoadingScreen } from './components/AppLoadingScreen';

const MainAppContent: React.FC = () => {
  const {
    activePreviewMaterial,
    setActivePreviewMaterial,
    isAdminOpen
  } = useStudy();

  const [isLoading, setIsLoading] = useState<boolean>(true);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-indigo-500 selection:text-white">
      {/* Intro & Loading Animation Screen */}
      {isLoading && (
        <AppLoadingScreen onComplete={() => setIsLoading(false)} onSkip={() => setIsLoading(false)} />
      )}

      {/* Top Header with Admin Entry */}
      <Header />

      {/* Main Subject Materials Stream */}
      <main className="flex-1">
        <SubjectMaterialsPage />
      </main>

      {/* Active PDF / Video Note Player Modal */}
      {activePreviewMaterial && (
        <LecturePlayerModal
          material={activePreviewMaterial}
          onClose={() => setActivePreviewMaterial(null)}
        />
      )}

      {/* Admin Portal Modal */}
      {isAdminOpen && <AdminPortalPage />}
    </div>
  );
};

export default function App() {
  return (
    <StudyProvider>
      <MainAppContent />
    </StudyProvider>
  );
}
