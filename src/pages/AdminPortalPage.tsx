import React, { useMemo, useState } from 'react';
import {
  MessageSquare,
  Lock,
  Settings,
  Database,
  Shield,
  UploadCloud,
  Power,
  PowerOff,
  Loader2,
  ShieldAlert,
  Globe,
  FolderKanban
} from 'lucide-react';
import { AdminUploadLecturesPanel, buildAdminBatchGroups } from '../components/AdminUploadLecturesPanel';
import { AdminYukiChatsPanel } from '../components/AdminYukiChatsPanel';
import { AdminPasswordPanel } from '../components/AdminPasswordPanel';
import { AdminStreamingSettingsPanel } from '../components/AdminStreamingSettingsPanel';
import { AdminAiNotepadUploader, AiNotepadTargetOption, AiNotepadSubFolderOption } from '../components/AdminAiNotepadUploader';
import { AdminCustomFoldersPanel } from '../components/AdminCustomFoldersPanel';
import { useStudy } from '../context/StudyContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface AdminPortalPageProps {
  soundEnabled?: boolean;
  hapticsEnabled?: boolean;
  showToast?: (msg: string, type?: 'info' | 'success' | 'error' | 'theme') => void;
  onClose?: () => void;
  onSwitchToLiveMode?: () => void;
}

export const AdminPortalPage: React.FC<AdminPortalPageProps> = ({
  soundEnabled: propSoundEnabled,
  hapticsEnabled: propHapticsEnabled,
  showToast: propShowToast,
  onClose,
  onSwitchToLiveMode
}) => {
  const {
    subjects,
    subFolders,
    customFolders,
    createStudyMaterial,
    lightsOutEnabled,
    lightsOutConfig,
    setLightsOutEnabled,
    soundEnabled: ctxSoundEnabled,
    hapticsEnabled: ctxHapticsEnabled,
    showToast: ctxShowToast
  } = useStudy();

  const soundEnabled = propSoundEnabled ?? ctxSoundEnabled;
  const hapticsEnabled = propHapticsEnabled ?? ctxHapticsEnabled;
  const showToast = propShowToast ?? ctxShowToast;

  const [activeTab, setActiveTab] = useState<'upload' | 'notepad' | 'folders' | 'streaming' | 'password' | 'chats'>('upload');
  const [isTogglingLightsOut, setIsTogglingLightsOut] = useState(false);

  const handleToggleWebsiteShutdown = async () => {
    if (isTogglingLightsOut) return;
    setIsTogglingLightsOut(true);
    playSound('click', soundEnabled);
    const nextState = !lightsOutEnabled;
    try {
      const res = await setLightsOutEnabled(nextState);
      if (res.ok) {
        playSound('success', soundEnabled);
        triggerHaptic(nextState ? 'medium' : 'success', hapticsEnabled);
        showToast(
          nextState
            ? 'Website TURNED OFF — Visitors see maintenance mode. Only Admins can enter using Admin Code.'
            : 'Website is now LIVE again for all students.',
          'success'
        );
      } else {
        triggerHaptic('error', hapticsEnabled);
        showToast(res.error || 'Could not update website shutdown state.', 'error');
      }
    } finally {
      setIsTogglingLightsOut(false);
    }
  };

  const tabs = [
    { id: 'upload', label: 'Upload Lectures', icon: UploadCloud },
    { id: 'notepad', label: 'AI Uploader', icon: Database },
    { id: 'folders', label: 'Custom Folders', icon: FolderKanban },
    { id: 'streaming', label: 'Cloud Server & Streaming', icon: Settings },
    { id: 'password', label: 'Admin Security & Shutdown', icon: Lock },
    { id: 'chats', label: 'AI Yuki Chats', icon: MessageSquare }
  ];

  const notepadTargets: AiNotepadTargetOption[] = useMemo(() => {
    const groups = buildAdminBatchGroups(subjects, customFolders);
    const subjectMap = new Map(subjects.map((s) => [s.id, s]));
    const list: AiNotepadTargetOption[] = [];
    for (const g of groups) {
      for (const item of g.items) {
        const subObj = subjectMap.get(item.id);
        list.push({
          id: item.id,
          batchKey: g.key,
          batchLabel: item.batchLabel,
          cleanTitle: item.cleanTitle,
          allowedSubFolders: subObj?.allowedSubFolders
        });
      }
    }
    return list;
  }, [subjects, customFolders]);

  const notepadSubFolders: AiNotepadSubFolderOption[] = subFolders.map((sf) => ({
    id: sf.id,
    title: sf.title
  }));

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#e8f1fb] text-[#0f172a] p-4 sm:p-6 md:p-8 buttery-smooth-120fps animate-fadeIn">
      {/* Subtle ambient washes so frosted glass refracts depth naturally */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden="true">
        <div className="absolute -top-32 -left-24 w-[460px] h-[460px] rounded-full bg-sky-300/35 blur-3xl" />
        <div className="absolute top-1/4 -right-28 w-[520px] h-[520px] rounded-full bg-indigo-300/30 blur-3xl" />
        <div className="absolute -bottom-36 left-1/3 w-[480px] h-[480px] rounded-full bg-cyan-300/25 blur-3xl" />
      </div>

      <div className="relative z-10 max-w-7xl mx-auto space-y-6">
        <div className="solid-liquid-glass-surface p-5 sm:p-6 rounded-[24px] flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0f172a] flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-sky-500/12 border border-sky-500/30 text-sky-600 flex items-center justify-center shadow-md">
                <Shield className="w-5 h-5" />
              </div>
              Master Admin Control Center
            </h1>
            <p className="text-sm text-[#475569] font-medium mt-1">
              Manage lecture uploads, duplicate protection, website shutdown control, and security settings.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isTogglingLightsOut}
              onClick={handleToggleWebsiteShutdown}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm transition-all shadow-md buttery-click-press cursor-pointer disabled:opacity-60 ${
                lightsOutEnabled
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-500/25'
                  : 'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-500/25'
              }`}
            >
              {isTogglingLightsOut ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : lightsOutEnabled ? (
                <Power className="w-4 h-4" />
              ) : (
                <PowerOff className="w-4 h-4" />
              )}
              <span>{lightsOutEnabled ? 'Website OFF · Turn ON' : 'Turn Off Website'}</span>
            </button>

            {onSwitchToLiveMode && (
              <button
                onClick={() => {
                  playSound('click', soundEnabled);
                  onSwitchToLiveMode();
                }}
                className="px-5 py-2.5 bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 border border-sky-500/30 font-semibold rounded-xl transition-all shadow-md buttery-click-press cursor-pointer"
              >
                Switch to Live Mode
              </button>
            )}
            {onClose && (
              <button
                onClick={() => {
                  playSound('click', soundEnabled);
                  onClose();
                }}
                className="px-5 py-2.5 bg-white/65 hover:bg-white/90 text-slate-700 font-semibold rounded-xl border border-white/85 shadow-sm transition-all buttery-click-press cursor-pointer"
              >
                Close Portal
              </button>
            )}
          </div>
        </div>

        {lightsOutEnabled && (
          <div className="rounded-2xl bg-rose-600 text-white px-4 py-3 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm font-semibold">
              <PowerOff className="w-4 h-4 shrink-0" />
              <span>
                Website is currently TURNED OFF for all visitors. Only verified Admins can bypass using the Admin Code.
              </span>
            </div>
            <button
              type="button"
              disabled={isTogglingLightsOut}
              onClick={handleToggleWebsiteShutdown}
              className="px-4 py-1.5 rounded-xl bg-white text-rose-700 hover:bg-rose-50 font-extrabold text-xs whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {isTogglingLightsOut ? 'Updating...' : 'Turn Website Back ON'}
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  playSound('click', soundEnabled);
                  triggerHaptic('light', hapticsEnabled);
                  setActiveTab(tab.id as typeof activeTab);
                }}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm whitespace-nowrap transition-all duration-200 cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-r from-sky-500 to-sky-600 text-white shadow-lg shadow-sky-500/25'
                    : 'solid-liquid-glass-bar text-[#475569] hover:text-[#0f172a]'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-sky-600'}`} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab Content Panel */}
        <div className="solid-liquid-glass-surface rounded-[24px] p-4 sm:p-6">
          {activeTab === 'upload' && (
            <AdminUploadLecturesPanel
              soundEnabled={soundEnabled}
              hapticsEnabled={hapticsEnabled}
              showToast={showToast}
            />
          )}
          {activeTab === 'notepad' && (
            <AdminAiNotepadUploader
              targets={notepadTargets}
              subFolders={notepadSubFolders}
              defaultSubjectId={subjects[0]?.id || 'science'}
              defaultSubFolderId="lecture"
              onUploadSingleMaterial={async (mat) => {
                await createStudyMaterial(mat);
              }}
              showToast={showToast}
              soundEnabled={soundEnabled}
              hapticsEnabled={hapticsEnabled}
            />
          )}
          {activeTab === 'folders' && (
            <AdminCustomFoldersPanel
              soundEnabled={soundEnabled}
              hapticsEnabled={hapticsEnabled}
              showToast={showToast}
            />
          )}
          {activeTab === 'streaming' && <AdminStreamingSettingsPanel />}
          {activeTab === 'password' && (
            <div className="space-y-6">
              {/* Turn Off The Website (Temporary Maintenance Shutdown) Control */}
              <div className="max-w-3xl mx-auto rounded-[26px] solid-liquid-glass-surface p-5 sm:p-7 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div
                      className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${
                        lightsOutEnabled
                          ? 'bg-rose-500/15 border-rose-500/35 text-rose-600'
                          : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-600'
                      }`}
                    >
                      {lightsOutEnabled ? (
                        <PowerOff className="w-5 h-5" />
                      ) : (
                        <Globe className="w-5 h-5" />
                      )}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base sm:text-lg font-extrabold text-[#14171F]">
                          Turn Off The Website
                        </h2>
                        <span
                          className={`text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-md border ${
                            lightsOutEnabled
                              ? 'bg-rose-500/12 text-rose-700 border-rose-500/30'
                              : 'bg-emerald-500/12 text-emerald-700 border-emerald-500/30'
                          }`}
                        >
                          {lightsOutEnabled ? 'Website Turned OFF' : 'Website LIVE'}
                        </span>
                      </div>
                      <p className="text-xs text-[#5A6275] font-medium mt-1 leading-relaxed">
                        Temporarily shuts down the website for maintenance purposes. All public visitors see the shutdown notice, while Admins can still unlock and manage everything using the Admin Code.
                      </p>
                      {lightsOutConfig.updatedAt && (
                        <p className="text-[11px] text-[#64748b] font-medium mt-1.5">
                          Last updated: {new Date(lightsOutConfig.updatedAt).toLocaleString()}
                          {lightsOutConfig.updatedBy ? ` · By ${lightsOutConfig.updatedBy}` : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isTogglingLightsOut}
                    onClick={handleToggleWebsiteShutdown}
                    className={`no-liquid inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-xs sm:text-sm font-extrabold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 transition-all shadow-md ${
                      lightsOutEnabled
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        : 'bg-rose-600 hover:bg-rose-500 text-white'
                    }`}
                  >
                    {isTogglingLightsOut ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : lightsOutEnabled ? (
                      <Power className="w-4 h-4" />
                    ) : (
                      <PowerOff className="w-4 h-4" />
                    )}
                    <span>{lightsOutEnabled ? 'Turn Website ON' : 'Turn Off Website'}</span>
                  </button>
                </div>

                {lightsOutEnabled && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-800 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>
                      Maintenance shutdown is active across all visitors. Only the Admin Code bypasses the lock screen.
                    </span>
                  </div>
                )}
              </div>

              <AdminPasswordPanel />
            </div>
          )}
          {activeTab === 'chats' && (
            <AdminYukiChatsPanel soundEnabled={soundEnabled} hapticsEnabled={hapticsEnabled} showToast={showToast} />
          )}
        </div>
      </div>
    </div>
  );
};