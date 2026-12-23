import React, { useMemo, useRef, useState } from 'react';
import {
  FolderPlus,
  Image as ImageIcon,
  Layers,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
  Check,
  X,
  Crop
} from 'lucide-react';
import { CustomFolderKind, CustomFolderRecord } from '../types';
import { useStudy } from '../context/StudyContext';
import { EXTRA_BATCH_DPS } from '../data/initialData';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { AdminImageCropperModal, CropAspectPresetId } from './AdminImageCropperModal';

interface AdminCustomFoldersPanelProps {
  soundEnabled?: boolean;
  hapticsEnabled?: boolean;
  showToast?: (msg: string, type?: 'info' | 'success' | 'error' | 'theme') => void;
}

const FOLDER_KIND_OPTIONS: ReadonlyArray<{
  value: CustomFolderKind;
  label: string;
  hint: string;
}> = [
  { value: 'batch', label: 'Batch', hint: 'Top-level study batch card' },
  { value: 'sub_batch', label: 'Sub-Batch', hint: 'Inside Next Toppers, PW, or a batch' },
  { value: 'subject', label: 'Subject Folder', hint: 'Subject inside a batch or sub-batch' },
  { value: 'sub_folder', label: 'Sub-Folder', hint: 'Resource tab like Notes, DPP, Tests' }
];

const BUILT_IN_DP_SLOTS: ReadonlyArray<{
  id: string;
  label: string;
  category: string;
  defaultImage: string;
  isVideoDefault?: boolean;
}> = [
  {
    id: 'next_toppers',
    label: 'Next Toppers',
    category: 'Root Batch',
    defaultImage: EXTRA_BATCH_DPS.next_toppers
  },
  {
    id: 'pw',
    label: 'Physics Wallah',
    category: 'Root Batch',
    defaultImage: EXTRA_BATCH_DPS.pw
  },
  {
    id: 'science_and_fun',
    label: 'Science and Fun',
    category: 'Root Batch',
    defaultImage: EXTRA_BATCH_DPS.science_and_fun
  },
  {
    id: 'mps_works',
    label: 'MPS Works',
    category: 'Root Batch',
    defaultImage: '/mps-poster.jpg',
    isVideoDefault: true
  },
  {
    id: 'aarambh',
    label: '10th Aarambh Batch 2.0',
    category: 'Next Toppers',
    defaultImage: EXTRA_BATCH_DPS.aarambh
  },
  {
    id: 'abhay_26',
    label: '10th Abhay Batch 2027',
    category: 'Next Toppers',
    defaultImage: EXTRA_BATCH_DPS.abhay_26
  },
  {
    id: 'project_45',
    label: 'Project 45 Class 10th',
    category: 'Physics Wallah',
    defaultImage: EXTRA_BATCH_DPS.project_45
  }
];

function formatKindLabel(kind: CustomFolderKind): string {
  switch (kind) {
    case 'batch':
      return 'Batch';
    case 'sub_batch':
      return 'Sub-Batch';
    case 'subject':
      return 'Subject';
    case 'sub_folder':
      return 'Sub-Folder';
    default:
      return kind;
  }
}

export const AdminCustomFoldersPanel: React.FC<AdminCustomFoldersPanelProps> = ({
  soundEnabled: propSound,
  hapticsEnabled: propHaptics,
  showToast: propToast
}) => {
  const {
    subjects,
    customFolders,
    folderDpOverrides,
    createCustomFolderLive,
    updateFolderDpLive,
    resetFolderDpLive,
    deleteCustomFolderLive,
    soundEnabled: ctxSound,
    hapticsEnabled: ctxHaptics,
    showToast: ctxToast
  } = useStudy();

  const soundEnabled = propSound ?? ctxSound;
  const hapticsEnabled = propHaptics ?? ctxHaptics;
  const showToast = propToast ?? ctxToast;

  const [kind, setKind] = useState<CustomFolderKind>('batch');
  const [title, setTitle] = useState<string>('');
  const [code, setCode] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [parentId, setParentId] = useState<string>('root');
  const [dpMode, setDpMode] = useState<'default' | 'upload' | 'url'>('default');
  const [dpUrlInput, setDpUrlInput] = useState<string>('');
  const [uploadedDpDataUrl, setUploadedDpDataUrl] = useState<string>('');
  const [isCreating, setIsCreating] = useState<boolean>(false);
  const [isProcessingNewImage, setIsProcessingNewImage] = useState<boolean>(false);

  const [busyDpFolderId, setBusyDpFolderId] = useState<string | null>(null);
  const [editingUrlFolderId, setEditingUrlFolderId] = useState<string | null>(null);
  const [editingUrlValue, setEditingUrlValue] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [cropSession, setCropSession] = useState<{
    target: 'new_folder' | string;
    imageSrc: string;
    title: string;
    defaultAspect: CropAspectPresetId;
  } | null>(null);

  const newDpInputRef = useRef<HTMLInputElement | null>(null);
  const slotFileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingSlotIdRef = useRef<string | null>(null);

  const parentOptions = useMemo(() => {
    if (kind === 'batch') {
      return [{ id: 'root', label: 'Main Dashboard (Root)' }];
    }
    if (kind === 'sub_batch') {
      const base = [
        { id: 'next_toppers', label: 'Next Toppers' },
        { id: 'pw', label: 'Physics Wallah' },
        { id: 'science_and_fun', label: 'Science and Fun' }
      ];
      const customBatches = customFolders
        .filter((cf) => cf.kind === 'batch')
        .map((cf) => ({ id: cf.id, label: cf.title }));
      return [...base, ...customBatches];
    }
    if (kind === 'subject') {
      const base = [
        { id: 'aarambh', label: '10th Aarambh Batch 2.0 (Next Toppers)' },
        { id: 'abhay_26', label: '10th Abhay Batch 2027 (Next Toppers)' },
        { id: 'project_45', label: 'Project 45 Class 10th (PW)' },
        { id: 'science_and_fun', label: 'Science and Fun' }
      ];
      const customTargets = customFolders
        .filter((cf) => cf.kind === 'batch' || cf.kind === 'sub_batch')
        .map((cf) => ({ id: cf.id, label: `${cf.title} (${formatKindLabel(cf.kind)})` }));
      return [...base, ...customTargets];
    }
    return [
      { id: 'all', label: 'All Subjects' },
      ...subjects.map((s) => ({ id: s.id, label: s.title }))
    ];
  }, [kind, customFolders, subjects]);

  const handleKindChange = (nextKind: CustomFolderKind) => {
    setKind(nextKind);
    if (nextKind === 'batch') setParentId('root');
    else if (nextKind === 'sub_batch') setParentId('next_toppers');
    else if (nextKind === 'subject') setParentId('aarambh');
    else setParentId('all');
  };

  const readImageFileToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        if (!result) reject(new Error('Empty image file.'));
        else resolve(result);
      };
      reader.onerror = () => reject(new Error('Could not read that image file.'));
      reader.readAsDataURL(file);
    });

  const getDefaultAspectForTarget = (targetId: string): CropAspectPresetId => {
    const low = targetId.toLowerCase();
    if (
      low === 'aarambh' ||
      low === 'abhay_26' ||
      low === 'project_45' ||
      low === 'udaan_10'
    ) {
      return '16:9';
    }
    const cf = customFolders.find((item) => item.id === targetId);
    if (cf && (cf.kind === 'sub_batch' || cf.kind === 'subject')) {
      return '16:9';
    }
    return '1:1';
  };

  const handlePickNewFolderImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file (JPG, PNG, or WebP).', 'error');
      return;
    }
    setIsProcessingNewImage(true);
    try {
      const rawDataUrl = await readImageFileToDataUrl(file);
      setCropSession({
        target: 'new_folder',
        imageSrc: rawDataUrl,
        title: `Crop DP · ${title.trim() || formatKindLabel(kind)}`,
        defaultAspect: kind === 'sub_batch' || kind === 'subject' ? '16:9' : '1:1'
      });
    } catch (err: any) {
      showToast(err?.message || 'Could not read that image file.', 'error');
    } finally {
      setIsProcessingNewImage(false);
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      showToast('Please enter a folder name.', 'error');
      return;
    }
    if (isCreating) return;

    let finalAvatar: string | undefined;
    if (dpMode === 'upload' && uploadedDpDataUrl) {
      finalAvatar = uploadedDpDataUrl;
    } else if (dpMode === 'url' && dpUrlInput.trim()) {
      finalAvatar = dpUrlInput.trim();
    }

    setIsCreating(true);
    playSound('click', soundEnabled);
    try {
      const res = await createCustomFolderLive({
        title: cleanTitle,
        kind,
        parentId: parentId || 'root',
        code: code.trim() || undefined,
        description: description.trim() || undefined,
        avatarUrl: finalAvatar
      });
      if (res.ok) {
        setTitle('');
        setCode('');
        setDescription('');
        setDpMode('default');
        setDpUrlInput('');
        setUploadedDpDataUrl('');
      }
    } finally {
      setIsCreating(false);
    }
  };

  const handleSlotUploadClick = (folderId: string) => {
    pendingSlotIdRef.current = folderId;
    slotFileInputRef.current?.click();
  };

  const handleSlotFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = pendingSlotIdRef.current;
    e.target.value = '';
    pendingSlotIdRef.current = null;
    if (!file || !targetId) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select an image file (JPG, PNG, or WebP).', 'error');
      return;
    }

    setBusyDpFolderId(targetId);
    try {
      const rawDataUrl = await readImageFileToDataUrl(file);
      const slotMeta = BUILT_IN_DP_SLOTS.find((s) => s.id === targetId);
      const customMeta = customFolders.find((c) => c.id === targetId);
      const targetLabel = slotMeta?.label || customMeta?.title || 'Folder';
      setCropSession({
        target: targetId,
        imageSrc: rawDataUrl,
        title: `Crop DP · ${targetLabel}`,
        defaultAspect: getDefaultAspectForTarget(targetId)
      });
    } catch (err: any) {
      showToast(err?.message || 'Could not read selected image file.', 'error');
    } finally {
      setBusyDpFolderId(null);
    }
  };

  const handleApplyCropSession = async (croppedDataUrl: string) => {
    if (!cropSession) return;
    const { target } = cropSession;
    if (target === 'new_folder') {
      setUploadedDpDataUrl(croppedDataUrl);
      setDpMode('upload');
      setCropSession(null);
      showToast('Cropped DP ready for this folder.', 'success');
      return;
    }
    setBusyDpFolderId(target);
    try {
      const res = await updateFolderDpLive(target, croppedDataUrl);
      if (res.ok) {
        setCropSession(null);
        setEditingUrlFolderId(null);
        setEditingUrlValue('');
      }
    } finally {
      setBusyDpFolderId(null);
    }
  };

  const handleSaveSlotUrl = async (folderId: string) => {
    const cleanUrl = editingUrlValue.trim();
    if (!cleanUrl) {
      showToast('Paste an image URL first.', 'error');
      return;
    }
    setBusyDpFolderId(folderId);
    try {
      const res = await updateFolderDpLive(folderId, cleanUrl);
      if (res.ok) {
        setEditingUrlFolderId(null);
        setEditingUrlValue('');
      }
    } finally {
      setBusyDpFolderId(null);
    }
  };

  const handleResetSlotDefault = async (folderId: string) => {
    setBusyDpFolderId(folderId);
    playSound('click', soundEnabled);
    try {
      await resetFolderDpLive(folderId);
    } finally {
      setBusyDpFolderId(null);
    }
  };

  const handleDeleteFolder = async (cf: CustomFolderRecord) => {
    if (confirmDeleteId !== cf.id) {
      setConfirmDeleteId(cf.id);
      triggerHaptic('light', hapticsEnabled);
      return;
    }
    setDeletingId(cf.id);
    try {
      await deleteCustomFolderLive(cf.id);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const getParentName = (cf: CustomFolderRecord): string => {
    if (!cf.parentId || cf.parentId === 'root') return 'Main Dashboard';
    if (cf.parentId === 'all') return 'All Subjects';
    if (cf.parentId === 'next_toppers') return 'Next Toppers';
    if (cf.parentId === 'pw') return 'Physics Wallah';
    if (cf.parentId === 'science_and_fun') return 'Science and Fun';
    if (cf.parentId === 'aarambh') return '10th Aarambh Batch 2.0';
    if (cf.parentId === 'abhay_26') return '10th Abhay Batch 2027';
    if (cf.parentId === 'project_45') return 'Project 45 Class 10th';
    const matchCustom = customFolders.find((item) => item.id === cf.parentId);
    if (matchCustom) return matchCustom.title;
    const matchSubject = subjects.find((item) => item.id === cf.parentId);
    if (matchSubject) return matchSubject.title;
    return cf.parentId;
  };

  const newPreviewImage =
    dpMode === 'upload' && uploadedDpDataUrl
      ? uploadedDpDataUrl
      : dpMode === 'url' && dpUrlInput.trim()
      ? dpUrlInput.trim()
      : EXTRA_BATCH_DPS.aarambh;

  return (
    <div className="space-y-8 text-slate-900 dark:text-slate-100">
      {/* Hidden shared file input for updating any existing folder DP */}
      <input
        ref={slotFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleSlotFileChange}
      />

      {/* Section 1: Create Custom Folder */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200/70 dark:border-white/[0.08]">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <FolderPlus className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <span>Create Custom Folder</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
              Add new batches, sub-batches, subject folders, or resource sub-folders live across all devices.
            </p>
          </div>
        </div>

        <form onSubmit={handleCreateFolder} className="space-y-5">
          {/* Folder Type Selector */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Folder Type
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {FOLDER_KIND_OPTIONS.map((opt) => {
                const isSelected = kind === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleKindChange(opt.value)}
                    className={`px-3.5 py-2.5 rounded-xl text-left transition-all cursor-pointer border ${
                      isSelected
                        ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                        : 'bg-white/70 hover:bg-white text-slate-800 border-slate-200/90 dark:bg-slate-900/65 dark:hover:bg-slate-800/80 dark:text-slate-100 dark:border-white/[0.12]'
                    }`}
                  >
                    <div className="text-xs sm:text-sm font-bold leading-tight whitespace-nowrap">
                      {opt.label}
                    </div>
                    <div
                      className={`text-[11px] mt-0.5 line-clamp-1 ${
                        isSelected ? 'text-sky-100' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {opt.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="cf-title" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Folder Name
              </label>
              <input
                id="cf-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Board Booster 2027, Chemistry Notes..."
                required
                className="w-full h-11 rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200/90 dark:border-white/[0.14] px-3.5 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cf-parent" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Parent Location
              </label>
              <select
                id="cf-parent"
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                className="w-full h-11 rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200/90 dark:border-white/[0.14] px-3.5 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              >
                {parentOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cf-code" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Short Code (Optional)
              </label>
              <input
                id="cf-code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. BB-27, REV"
                className="w-full h-11 rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200/90 dark:border-white/[0.14] px-3.5 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cf-desc" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Description (Optional)
              </label>
              <input
                id="cf-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short note about what's inside"
                className="w-full h-11 rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200/90 dark:border-white/[0.14] px-3.5 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
          </div>

          {/* Folder DP Configuration */}
          <div className="pt-2 space-y-3">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Folder Profile Picture (DP)
            </label>

            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="w-20 h-20 rounded-2xl overflow-hidden border border-slate-200 dark:border-white/[0.14] bg-slate-100 dark:bg-slate-800 shrink-0 flex items-center justify-center">
                <img
                  src={newPreviewImage}
                  alt="Folder DP preview"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="flex-1 space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDpMode('default')}
                    className={`h-9 px-3.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                      dpMode === 'default'
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-sky-600 dark:border-sky-500'
                        : 'bg-white/75 text-slate-700 border-slate-200 hover:bg-white dark:bg-white/[0.07] dark:text-slate-200 dark:border-white/[0.14] dark:hover:bg-white/[0.14]'
                    }`}
                  >
                    Use Default DP
                  </button>

                  <input
                    ref={newDpInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handlePickNewFolderImage}
                  />
                  <button
                    type="button"
                    onClick={() => newDpInputRef.current?.click()}
                    disabled={isProcessingNewImage}
                    className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                      dpMode === 'upload'
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white/75 text-slate-700 border-slate-200 hover:bg-white dark:bg-white/[0.07] dark:text-slate-200 dark:border-white/[0.14] dark:hover:bg-white/[0.14]'
                    }`}
                  >
                    {isProcessingNewImage ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>Upload Image</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDpMode('url')}
                    className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                      dpMode === 'url'
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white/75 text-slate-700 border-slate-200 hover:bg-white dark:bg-white/[0.07] dark:text-slate-200 dark:border-white/[0.14] dark:hover:bg-white/[0.14]'
                    }`}
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>Image URL</span>
                  </button>

                  {((dpMode === 'upload' && uploadedDpDataUrl) ||
                    (dpMode === 'url' && dpUrlInput.trim())) && (
                    <button
                      type="button"
                      onClick={() =>
                        setCropSession({
                          target: 'new_folder',
                          imageSrc:
                            dpMode === 'upload' ? uploadedDpDataUrl : dpUrlInput.trim(),
                          title: `Crop DP · ${title.trim() || formatKindLabel(kind)}`,
                          defaultAspect:
                            kind === 'sub_batch' || kind === 'subject' ? '16:9' : '1:1'
                        })
                      }
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-semibold border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 dark:border-sky-400/35 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-500/25 cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <Crop className="w-3.5 h-3.5" />
                      <span>Crop DP</span>
                    </button>
                  )}
                </div>

                {dpMode === 'url' && (
                  <input
                    type="url"
                    value={dpUrlInput}
                    onChange={(e) => setDpUrlInput(e.target.value)}
                    placeholder="https://example.com/folder-dp.jpg"
                    className="w-full h-10 rounded-xl bg-white/85 dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-3 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                  />
                )}
              </div>
            </div>
          </div>

          <div className="pt-1">
            <button
              type="submit"
              disabled={isCreating}
              className="inline-flex items-center justify-center gap-2 h-11 px-6 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-bold shadow-sm cursor-pointer disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              {isCreating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FolderPlus className="w-4 h-4" />
              )}
              <span>{isCreating ? 'Creating Folder...' : 'Create Folder Live'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Section 2: Customize Built-In Batch & Sub-Batch Profile Pictures */}
      <section className="space-y-4 pt-6 border-t border-slate-200/70 dark:border-white/[0.08]">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <ImageIcon className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            <span>Batch Profile Pictures (DP)</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
            Upload a custom DP image, paste an image link, or reset any study batch back to its default icon.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {BUILT_IN_DP_SLOTS.map((slot) => {
            const overrideUrl = folderDpOverrides[slot.id];
            const currentImg = overrideUrl || slot.defaultImage;
            const isBusy = busyDpFolderId === slot.id;
            const isEditingUrl = editingUrlFolderId === slot.id;

            return (
              <div
                key={slot.id}
                className="rounded-2xl bg-white/70 dark:bg-slate-900/65 border border-slate-200/80 dark:border-white/[0.1] p-3.5 space-y-3"
              >
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.14] bg-slate-100 dark:bg-slate-800 shrink-0">
                    <img
                      src={currentImg}
                      alt={slot.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{slot.label}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {slot.category} · {overrideUrl ? 'Custom DP' : 'Default DP'}
                    </p>
                  </div>
                </div>

                {isEditingUrl ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="url"
                      value={editingUrlValue}
                      onChange={(e) => setEditingUrlValue(e.target.value)}
                      placeholder="https://..."
                      className="flex-1 min-w-0 h-9 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-white/[0.14] px-2.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                    />
                    <button
                      type="button"
                      disabled={isBusy || !editingUrlValue.trim()}
                      onClick={() =>
                        setCropSession({
                          target: slot.id,
                          imageSrc: editingUrlValue.trim(),
                          title: `Crop DP · ${slot.label}`,
                          defaultAspect: getDefaultAspectForTarget(slot.id)
                        })
                      }
                      title="Crop this URL image"
                      className="h-9 w-9 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-700 dark:bg-sky-500/15 dark:hover:bg-sky-500/25 dark:border-sky-400/35 dark:text-sky-300 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
                      aria-label="Crop DP URL"
                    >
                      <Crop className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSaveSlotUrl(slot.id)}
                      className="h-9 w-9 rounded-lg bg-sky-600 hover:bg-sky-500 text-white flex items-center justify-center shrink-0 cursor-pointer"
                      aria-label="Save DP URL"
                    >
                      {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingUrlFolderId(null);
                        setEditingUrlValue('');
                      }}
                      className="h-9 w-9 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] dark:text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
                      aria-label="Cancel URL edit"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSlotUploadClick(slot.id)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                      <span>Upload</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setCropSession({
                          target: slot.id,
                          imageSrc: currentImg,
                          title: `Crop DP · ${slot.label}`,
                          defaultAspect: getDefaultAspectForTarget(slot.id)
                        })
                      }
                      title="Crop & reframe current DP"
                      className="inline-flex items-center justify-center gap-1 h-8 px-2.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-700 dark:bg-sky-500/15 dark:hover:bg-sky-500/25 dark:border-sky-400/35 dark:text-sky-300 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <Crop className="w-3 h-3" />
                      <span>Crop</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setEditingUrlFolderId(slot.id);
                        setEditingUrlValue(overrideUrl && !overrideUrl.startsWith('data:') ? overrideUrl : '');
                      }}
                      className="inline-flex items-center justify-center h-8 px-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 dark:bg-white/[0.07] dark:hover:bg-white/[0.14] dark:border-white/[0.14] dark:text-slate-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      URL
                    </button>

                    {overrideUrl && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleResetSlotDefault(slot.id)}
                        title="Reset to default DP"
                        className="inline-flex items-center justify-center gap-1 h-8 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 dark:border-rose-400/35 dark:text-rose-300 text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Default</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 3: Created Custom Folders List */}
      <section className="space-y-4 pt-6 border-t border-slate-200/70 dark:border-white/[0.08]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <Layers className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            <span>Custom Folders ({customFolders.length})</span>
          </h2>
        </div>

        {customFolders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300/90 dark:border-white/[0.14] bg-white/40 dark:bg-slate-900/50 py-10 px-6 text-center">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">No custom folders created yet</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Use the form above to add a custom batch, sub-batch, subject, or sub-folder.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-white/[0.08] rounded-2xl bg-white/65 dark:bg-slate-900/65 border border-slate-200/80 dark:border-white/[0.1] overflow-hidden">
            {customFolders.map((cf) => {
              const dp = folderDpOverrides[cf.id] || cf.avatarUrl || EXTRA_BATCH_DPS.aarambh;
              const isBusy = busyDpFolderId === cf.id;
              const isConfirmingDelete = confirmDeleteId === cf.id;
              const isDeleting = deletingId === cf.id;

              return (
                <div
                  key={cf.id}
                  className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.14] bg-slate-100 dark:bg-slate-800 shrink-0">
                      <img
                        src={dp}
                        alt={cf.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{cf.title}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {formatKindLabel(cf.kind)} · Inside {getParentName(cf)}
                        {cf.code ? ` · ${cf.code}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSlotUploadClick(cf.id)}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 dark:bg-white/[0.07] dark:hover:bg-white/[0.14] dark:border-white/[0.14] dark:text-slate-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                      <span>Change DP</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setCropSession({
                          target: cf.id,
                          imageSrc: dp,
                          title: `Crop DP · ${cf.title}`,
                          defaultAspect: getDefaultAspectForTarget(cf.id)
                        })
                      }
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-700 dark:bg-sky-500/15 dark:hover:bg-sky-500/25 dark:border-sky-400/35 dark:text-sky-300 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <Crop className="w-3 h-3" />
                      <span>Crop</span>
                    </button>

                    {(folderDpOverrides[cf.id] || cf.avatarUrl) && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleResetSlotDefault(cf.id)}
                        className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 dark:bg-white/[0.07] dark:hover:bg-white/[0.14] dark:border-white/[0.14] dark:text-slate-300 text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Default</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => handleDeleteFolder(cf)}
                      className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap transition-colors ${
                        isConfirmingDelete
                          ? 'bg-rose-600 hover:bg-rose-500 text-white border-rose-600'
                          : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 dark:text-rose-300 dark:border-rose-400/35'
                      }`}
                    >
                      {isDeleting ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Trash2 className="w-3 h-3" />
                      )}
                      <span>{isConfirmingDelete ? 'Confirm Delete' : 'Delete'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <AdminImageCropperModal
        isOpen={Boolean(cropSession)}
        imageSrc={cropSession?.imageSrc || ''}
        title={cropSession?.title}
        defaultAspect={cropSession?.defaultAspect}
        onCancel={() => setCropSession(null)}
        onApply={handleApplyCropSession}
      />
    </div>
  );
};
