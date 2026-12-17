import React, { useMemo, useState } from 'react';
import { MessageSquare, Lock, Settings, Database, Shield, UploadCloud } from 'lucide-react';
import { AdminUploadLecturesPanel, buildAdminBatchGroups } from '../components/AdminUploadLecturesPanel';
import { AdminYukiChatsPanel } from '../components/AdminYukiChatsPanel';
import { AdminPasswordPanel } from '../components/AdminPasswordPanel';
import { AdminStreamingSettingsPanel } from '../components/AdminStreamingSettingsPanel';
import { AdminAiNotepadUploader, AiNotepadTargetOption, AiNotepadSubFolderOption } from '../components/AdminAiNotepadUploader';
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
  soundEnabled = true,
  hapticsEnabled = true,
  showToast = () => {},
  onClose,
  onSwitchToLiveMode
}) => {
  const { subjects, subFolders, customFolders, createStudyMaterial } = useStudy();
  const [activeTab, setActiveTab] = useState<'upload' | 'notepad' | 'streaming' | 'password' | 'chats'>('upload');

  const tabs = [
    { id: 'upload', label: 'Upload Lectures', icon: UploadCloud },
    { id: 'notepad', label: 'AI Uploader', icon: Database },
    { id: 'streaming', label: 'Cloud Server & Streaming', icon: Settings },
    { id: 'password', label: 'Admin Security', icon: Lock },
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
    <div className="min-h-screen bg-[#eef4fa] text-[#0f172a] p-4 sm:p-6 md:p-8 buttery-smooth-120fps animate-fadeIn">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="liquid-acrylic-card p-5 sm:p-6 rounded-[24px] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0f172a] flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-sky-500/12 border border-sky-500/30 text-sky-600 flex items-center justify-center shadow-md">
                <Shield className="w-5 h-5" />
              </div>
              Master Admin Control Center
            </h1>
            <p className="text-sm text-[#475569] font-medium mt-1">
              Manage lecture uploads, duplicate protection, cloud server health, and security controls.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {onSwitchToLiveMode && (
              <button
                onClick={() => {
                  playSound('click', soundEnabled);
                  onSwitchToLiveMode();
                }}
                className="px-5 py-2.5 bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 border border-sky-500/30 font-semibold rounded-xl transition-all shadow-md buttery-click-press"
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
                className="px-5 py-2.5 bg-white/80 hover:bg-white text-slate-700 font-semibold rounded-xl border border-slate-200 shadow-md transition-all buttery-click-press"
              >
                Close Portal
              </button>
            )}
          </div>
        </div>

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
                    : 'liquid-acrylic-bar text-[#475569] hover:text-[#0f172a]'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-sky-600'}`} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab Content Panel */}
        <div className="liquid-acrylic-card rounded-[24px] p-4 sm:p-6 shadow-xl">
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
          {activeTab === 'streaming' && <AdminStreamingSettingsPanel />}
          {activeTab === 'password' && <AdminPasswordPanel />}
          {activeTab === 'chats' && (
            <AdminYukiChatsPanel soundEnabled={soundEnabled} hapticsEnabled={hapticsEnabled} showToast={showToast} />
          )}
        </div>
      </div>
    </div>
  );
};