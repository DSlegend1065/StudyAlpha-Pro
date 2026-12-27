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
  FolderKanban,
  MonitorSmartphone
} from 'lucide-react';
import { AdminUploadLecturesPanel, buildAdminBatchGroups } from '../components/AdminUploadLecturesPanel';
import { AdminYukiChatsPanel } from '../components/AdminYukiChatsPanel';
import { AdminPasswordPanel } from '../components/AdminPasswordPanel';
import { AdminStreamingSettingsPanel } from '../components/AdminStreamingSettingsPanel';
import { AdminAiNotepadUploader, AiNotepadTargetOption, AiNotepadSubFolderOption } from '../components/AdminAiNotepadUploader';
import { AdminCustomFoldersPanel } from '../components/AdminCustomFoldersPanel';
import { AdminLiveSessionsPanel } from '../components/AdminLiveSessionsPanel';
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

  const [activeTab, setActiveTab] = useState<'upload' | 'live' | 'notepad' | 'folders' | 'streaming' | 'password' | 'chats'>('upload');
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
    { id: 'live', label: 'Live Devices', icon: MonitorSmartphone },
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
    <div className="relative min-h-[75dvh] overflow-hidden bg-[#e8f1fb] dark:bg-transparent text-[#0f172a] dark:text-slate-100 rounded-[24px] sm:rounded-[28px] dark:rounded-none p-3 sm:p-6 md:p-8 animate-fadeIn">
      {/* Pure CSS radial washes contained inside Admin Portal — hidden in dark mode */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden z-0 rounded-[24px] sm:rounded-[28px] dark:hidden"
        aria-hidden="true"
        style={{
          background:
            'radial-gradient(460px circle at 10% 8%, rgba(125, 211, 252, 0.36) 0%, transparent 72%), radial-gradient(520px circle at 92% 28%, rgba(165, 180, 252, 0.3) 0%, transparent 72%), radial-gradient(480px circle at 38% 92%, rgba(103, 232, 249, 0.25) 0%, transparent 72%)'
        }}
      />

      <div className="relative z-10 max-w-7xl mx-auto space-y-4 sm:space-y-6">
        <div className="solid-liquid-glass-surface p-4 sm:p-6 rounded-[20px] sm:rounded-[24px] flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl md:text-3xl font-bold tracking-tight text-[#0f172a] dark:text-slate-50 flex items-center gap-2.5 sm:gap-3">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-sky-500/12 dark:bg-sky-500/18 border border-sky-500/30 dark:border-sky-400/35 text-sky-600 dark:text-sky-400 flex items-center justify-center shadow-sm shrink-0">
                <Shield className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <span className="leading-tight">Master Admin Control Center</span>
            </h1>
            <p className="text-xs sm:text-sm text-[#475569] dark:text-slate-300 font-medium mt-1.5">
              Manage lecture uploads, duplicate protection, website shutdown control, and security settings.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 w-full lg:w-auto">
            <button
              type="button"
              disabled={isTogglingLightsOut}
              onClick={handleToggleWebsiteShutdown}
              className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-colors shadow-sm cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                lightsOutEnabled
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-rose-600 hover:bg-rose-500 text-white'
              }`}
            >
              {isTogglingLightsOut ? (
                <Loader2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-spin" />
              ) : lightsOutEnabled ? (
                <Power className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              ) : (
                <PowerOff className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              )}
              <span>{lightsOutEnabled ? 'Website OFF · Turn ON' : 'Turn Off Website'}</span>
            </button>

            {onSwitchToLiveMode && (
              <button
                onClick={() => {
                  playSound('click', soundEnabled);
                  onSwitchToLiveMode();
                }}
                className="px-3.5 sm:px-5 py-2 sm:py-2.5 bg-sky-500/10 hover:bg-sky-500/20 dark:bg-sky-500/16 dark:hover:bg-sky-500/26 text-sky-700 dark:text-sky-300 border border-sky-500/30 dark:border-sky-400/35 font-semibold text-xs sm:text-sm rounded-xl transition-colors cursor-pointer whitespace-nowrap"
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
                className="px-3.5 sm:px-5 py-2 sm:py-2.5 bg-white/75 hover:bg-white dark:bg-white/[0.08] dark:hover:bg-white/[0.15] text-slate-700 dark:text-slate-200 font-semibold text-xs sm:text-sm rounded-xl border border-white/85 dark:border-white/15 shadow-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Close Portal
              </button>
            )}
          </div>
        </div>

        {lightsOutEnabled && (
          <div className="rounded-2xl bg-rose-600 dark:bg-rose-600/90 dark:border dark:border-rose-400/35 text-white px-4 py-3 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
              className="px-4 py-1.5 rounded-xl bg-white dark:bg-slate-950 text-rose-700 dark:text-rose-200 hover:bg-rose-50 dark:hover:bg-slate-900 font-extrabold text-xs whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {isTogglingLightsOut ? 'Updating...' : 'Turn Website Back ON'}
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-1.5 -mx-1 px-1 scrollbar-none">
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
                className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl font-semibold text-xs sm:text-sm whitespace-nowrap transition-colors duration-150 cursor-pointer shrink-0 ${
                  isActive
                    ? 'bg-gradient-to-r from-sky-500 to-sky-600 text-white shadow-sm'
                    : 'solid-liquid-glass-bar text-[#475569] hover:text-[#0f172a] dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${isActive ? 'text-white' : 'text-sky-600 dark:text-sky-400'}`} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab Content Panel */}
        <div className="solid-liquid-glass-surface rounded-[20px] sm:rounded-[24px] p-3 sm:p-6 overflow-x-clip">
          {activeTab === 'upload' && (
            <AdminUploadLecturesPanel
              soundEnabled={soundEnabled}
              hapticsEnabled={hapticsEnabled}
              showToast={showToast}
            />
          )}
          {activeTab === 'live' && <AdminLiveSessionsPanel />}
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
              <div className="max-w-3xl mx-auto rounded-[26px] liquid-acrylic-card p-5 sm:p-7 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div
                      className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${
                        lightsOutEnabled
                          ? 'bg-rose-500/15 border-rose-500/35 text-rose-600 dark:text-rose-400'
                          : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-600 dark:text-emerald-400'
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
                        <h2 className="text-base sm:text-lg font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                          Turn Off The Website
                        </h2>
                        <span
                          className={`text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-md border ${
                            lightsOutEnabled
                              ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30'
                              : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                          }`}
                        >
                          {lightsOutEnabled ? 'Website Turned OFF' : 'Website LIVE'}
                        </span>
                      </div>
                      <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-1 leading-relaxed">
                        Temporarily shuts down the website for maintenance purposes. All public visitors see the shutdown notice, while Admins can still unlock and manage everything using the Admin Code.
                      </p>
                      {lightsOutConfig.updatedAt && (
                        <p className="text-[11px] text-[#64748b] dark:text-slate-400 font-medium mt-1.5">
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
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 dark:bg-rose-500/15 px-4 py-2.5 text-xs font-semibold text-rose-800 dark:text-rose-200 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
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