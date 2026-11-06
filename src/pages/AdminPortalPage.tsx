import React, { useState, useRef, useEffect } from 'react';
import { useStudy } from '../context/StudyContext';
import { StudyMaterial } from '../types';
import {
  Shield,
  UploadCloud,
  Download,
  RotateCcw,
  Plus,
  Trash2,
  ArrowLeft,
  ChevronUp,
  ChevronDown,
  Sparkles,
  FileText,
  Play,
  Save,
  GripVertical,
  Video,
  Image as ImageIcon,
  Cloud,
  Check,
  FolderOpen,
  Layers,
  X,
  Database,
  Key,
  Copy,
  Clock,
  Search,
  RefreshCw,
  Film,
  Radio
} from 'lucide-react';
import { AdminLiveClassesManager } from '../components/AdminLiveClassesManager';
import {
  DEFAULT_3HR_EXCLUSIVE_KEYS,
  MASTER_EXCLUSIVE_KEYS,
  getCustomExclusiveKeys,
  saveCustomExclusiveKey
} from '../components/ExclusiveSecretCodeModal';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { ref, onValue, update as rtdbUpdate } from 'firebase/database';
import { rtdb } from '../firebase/config';
import {
  AccessKeyRecord,
  SPECIAL_1HR_KEYS,
  DEFAULT_STARTER_KEYS,
  saveAdminKeysCache,
  seedStarterKeysToRTDB
} from '../utils/deviceKeyVerification';
import {
  get20000Keys,
  downloadKeysAsTxt,
  downloadKeysAsCsv,
  downloadKeysAsJson,
  copyUnusedKeysToClipboard,
  uploadAll20000KeysToRTDB,
  generate20000KeyCollection,
  resetSingleKey
} from '../utils/twentyThousandKeys';

interface AdminPortalPageProps {
  onSwitchToLiveMode: () => void;
}

export const AdminPortalPage: React.FC<AdminPortalPageProps> = ({ onSwitchToLiveMode }) => {
  const {
    subjects,
    subFolders,
    studyMaterials,
    createStudyMaterial,
    updateStudyMaterial,
    deleteStudyMaterial,
    reorderStudyMaterials,
    pushAllLocalMaterialsToCloud,
    restoreAllDataFromGoogleDriveBackup,
    restoreAllDeletedMaterials,
    restoreAutoErasedData,
    resetToDefaultLibrary,
    exportBackupJson,
    importBackupJson,
    logoutAdmin,
    showToast,
    soundEnabled,
    hapticsEnabled,
    isFirebaseConnected
  } = useStudy();

  const [activeAdminTab, setActiveAdminTab] = useState<'materials' | 'live_classes' | 'reorder' | 'keys'>('materials');
  // Initialize immediately with the full 20,003 keys
  const [allAdminKeysCache, setAllAdminKeysCache] = useState<Record<string, AccessKeyRecord>>(() => get20000Keys().keysMap);
  const [isGeneratingKeys, setIsGeneratingKeys] = useState(false);
  const [genProgress, setGenProgress] = useState('');
  const [searchKey, setSearchKey] = useState('');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'UNUSED' | 'USED' | 'EXPIRED' | 'SPECIAL'>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [newExclusiveKeyInput, setNewExclusiveKeyInput] = useState('');
  const [customExclusiveKeysList, setCustomExclusiveKeysList] = useState<string[]>(() => getCustomExclusiveKeys());

  // Live Realtime Database Subscription for Keys with automatic starter seed fallback
  useEffect(() => {
    // 1. Ensure local state starts with full 20,000 keys so stats are immediately 20,003
    const { keysMap } = get20000Keys();
    setAllAdminKeysCache(keysMap);

    if (!rtdb) return;

    try {
      const keysRef = ref(rtdb, 'access_keys');
      const unsub = onValue(
        keysRef,
        (snapshot) => {
          const data = snapshot.val();
          if (data && typeof data === 'object' && Object.keys(data).length > 0) {
            // Merge RTDB keys with our 20,000 keys collection so we never drop below 20,000
            setAllAdminKeysCache((prev) => ({
              ...keysMap,
              ...prev,
              ...data
            }));
          }
        },
        (error) => {
          console.warn('RTDB access_keys read note (using local 20,000 keys):', error.message);
        }
      );
      return () => unsub();
    } catch (e) {
      console.warn('RTDB listener setup error:', e);
    }
  }, []);

  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [isPublishingOrder, setIsPublishingOrder] = useState(false);

  // Filter state for reordering
  const [filterSubject, setFilterSubject] = useState<string>('physics');
  const [filterSubFolder, setFilterSubFolder] = useState<string>('lecture');

  // Reorder local state & Dragging state
  const [reorderList, setReorderList] = useState<StudyMaterial[]>([]);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [hasReorderChanges, setHasReorderChanges] = useState(false);

  // New Material Form State
  const [newTitle, setNewTitle] = useState('');
  const [newSubjectId, setNewSubjectId] = useState('physics');
  const [newSubFolderId, setNewSubFolderId] = useState('lecture');
  const [newUrl, setNewUrl] = useState('');
  const [newThumbnailUrl, setNewThumbnailUrl] = useState('');
  const [newChapter, setNewChapter] = useState('');
  const [newSize, setNewSize] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lectureDpInputRef = useRef<HTMLInputElement>(null);
  const editDpInputRef = useRef<HTMLInputElement>(null);
  const exclusiveVideoInputRef = useRef<HTMLInputElement>(null);
  const [editingMaterialForDp, setEditingMaterialForDp] = useState<StudyMaterial | null>(null);
  const [isExtractingFrame, setIsExtractingFrame] = useState(false);
  const [extractedVideoName, setExtractedVideoName] = useState('');

  // Auto-recognize and extract thumbnail from video inside Exclusive Content folder
  const handleExclusiveVideoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('video/')) {
      showToast('Please select a valid video file (.mp4, .webm, .mkv)', 'error');
      return;
    }

    setIsExtractingFrame(true);
    setExtractedVideoName(file.name);
    showToast('Extracting thumbnail frame from lecture video...', 'info');

    const videoUrl = URL.createObjectURL(file);
    const tempVideo = document.createElement('video');
    tempVideo.src = videoUrl;
    tempVideo.muted = true;
    tempVideo.playsInline = true;

    tempVideo.onloadedmetadata = () => {
      // Seek to 1.5 seconds or 20%
      const seekTime = Math.min(2.0, (tempVideo.duration || 10) * 0.2);
      tempVideo.currentTime = seekTime;
    };

    tempVideo.onseeked = () => {
      const canvas = document.createElement('canvas');
      const width = tempVideo.videoWidth || 640;
      const height = tempVideo.videoHeight || 360;
      const maxDim = 854;
      let targetW = width;
      let targetH = height;
      if (targetW > maxDim || targetH > maxDim) {
        if (targetW > targetH) {
          targetH = Math.round((height * maxDim) / width);
          targetW = maxDim;
        } else {
          targetW = Math.round((width * maxDim) / height);
          targetH = maxDim;
        }
      }
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(tempVideo, 0, 0, targetW, targetH);
        const thumb = canvas.toDataURL('image/jpeg', 0.85);
        setNewThumbnailUrl(thumb);
        if (!newTitle.trim()) {
          setNewTitle(file.name.replace(/\.[^/.]+$/, ''));
        }
        showToast('Thumbnail recognized & extracted from video!', 'success');
        playSound('success', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
      }
      URL.revokeObjectURL(videoUrl);
      setIsExtractingFrame(false);
    };

    tempVideo.onerror = () => {
      URL.revokeObjectURL(videoUrl);
      setIsExtractingFrame(false);
      showToast('Could not extract frame from this video format', 'error');
    };
    e.target.value = '';
  };

  // Conditional SubFolders based on Selected Subject
  const getAvailableSubFolders = (subjectId: string) => {
    const sid = (subjectId || '').toLowerCase();
    const targetSubject = subjects.find((s) => s.id.toLowerCase() === sid);
    if (targetSubject && Array.isArray(targetSubject.allowedSubFolders)) {
      return subFolders.filter((sf) => targetSubject.allowedSubFolders.includes(sf.id));
    }

    return subFolders.filter((sf) => {
      // If math / maths, do not show ACP folder
      if (['math', 'maths'].includes(sid) && sf.id === 'acp') return false;
      // If physics, chemistry, or biology, do not show module folder
      if (['physics', 'chemistry', 'biology'].includes(sid) && sf.id === 'module') return false;
      // If english, sst, social, or hindi, do not show both ACP and module folder
      if (['english', 'sst', 'social', 'hindi'].includes(sid) && ['acp', 'module'].includes(sf.id)) return false;
      return true;
    });
  };

  const availableSubFolders = getAvailableSubFolders(newSubjectId);

  // Ensure newSubFolderId is valid whenever subject changes
  useEffect(() => {
    const validFolders = getAvailableSubFolders(newSubjectId);
    if (!validFolders.some((sf) => sf.id === newSubFolderId)) {
      if (validFolders.length > 0) {
        setNewSubFolderId(validFolders[0].id);
      }
    }
  }, [newSubjectId, subFolders]);

  // Handle image file selection from Google Files / Device File Picker
  const handleImageFileSelect = (e: React.ChangeEvent<HTMLInputElement>, isEditMode = false) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file', 'error');
      return;
    }

    showToast('Processing selected image...', 'info');

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (result) {
        const img = new window.Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const maxDim = 800;
          let width = img.width;
          let height = img.height;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            const compressedBase64 = canvas.toDataURL('image/jpeg', 0.85);

            if (isEditMode && editingMaterialForDp) {
              updateStudyMaterial(editingMaterialForDp.id, { thumbnailUrl: compressedBase64 });
              showToast(`Updated DP image for "${editingMaterialForDp.title}"!`, 'success');
              setEditingMaterialForDp(null);
            } else {
              setNewThumbnailUrl(compressedBase64);
              showToast('Image loaded from device / Google Files!', 'success');
            }
            playSound('pop', soundEnabled);
            triggerHaptic('medium', hapticsEnabled);
          }
        };
        img.src = result;
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Sync reorder list when filters change or materials update
  useEffect(() => {
    const list = studyMaterials
      .filter((m) => m.subjectId === filterSubject && m.subFolderId === filterSubFolder)
      .sort((a, b) => (a.orderIndex ?? 9999) - (b.orderIndex ?? 9999));
    setReorderList(list);
    setHasReorderChanges(false);
  }, [filterSubject, filterSubFolder, studyMaterials]);

  // Handle adding new material
  const handleAddMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newUrl.trim()) {
      showToast('Title and Drive/Video URL are required', 'error');
      return;
    }

    setIsSubmitting(true);
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    try {
      const isVideo =
        newSubFolderId === 'lecture' ||
        newUrl.includes('youtube.com') ||
        newUrl.includes('youtu.be') ||
        /\.(mp4|m3u8|webm)/i.test(newUrl);

      await createStudyMaterial({
        title: newTitle.trim(),
        subjectId: newSubjectId,
        subFolderId: newSubFolderId,
        driveUrl: newUrl.trim(),
        thumbnailUrl: newThumbnailUrl.trim() || undefined,
        type: isVideo ? 'video' : 'pdf',
        chapter: newChapter.trim() || 'General',
        size: newSize.trim() || (isVideo ? 'Stream' : '1.2 MB')
      });

      setNewTitle('');
      setNewUrl('');
      setNewThumbnailUrl('');
      setNewChapter('');
      setNewSize('');
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast('Material added successfully', 'success');
    } catch {
      showToast('Failed to add material', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMoveUp = (index: number) => {
    if (index <= 0) return;
    const updated = [...reorderList];
    const temp = updated[index];
    updated[index] = updated[index - 1];
    updated[index - 1] = temp;
    setReorderList(updated);
    setHasReorderChanges(true);
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  };

  const handleMoveDown = (index: number) => {
    if (index >= reorderList.length - 1) return;
    const updated = [...reorderList];
    const temp = updated[index];
    updated[index] = updated[index + 1];
    updated[index + 1] = temp;
    setReorderList(updated);
    setHasReorderChanges(true);
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  };

  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggingIndex(index);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggingIndex === null || draggingIndex === index) return;
    const updated = [...reorderList];
    const item = updated.splice(draggingIndex, 1)[0];
    updated.splice(index, 0, item);
    setDraggingIndex(index);
    setReorderList(updated);
    setHasReorderChanges(true);
  };

  const handleDragEnd = () => {
    setDraggingIndex(null);
  };

  const handleSaveReorder = async () => {
    setIsPublishingOrder(true);
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    try {
      const itemsToUpdate = reorderList.map((item, index) => ({
        ...item,
        orderIndex: index + 1
      }));
      await reorderStudyMaterials(itemsToUpdate);
      setHasReorderChanges(false);
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast('Order saved to cloud', 'success');
    } catch {
      showToast('Failed to save order', 'error');
    } finally {
      setIsPublishingOrder(false);
    }
  };

  const handleBroadcast = async () => {
    setIsBroadcasting(true);
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    try {
      await pushAllLocalMaterialsToCloud();
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast('All materials synced to cloud', 'success');
    } catch {
      showToast('Cloud sync failed', 'error');
    } finally {
      setIsBroadcasting(false);
    }
  };

  const handleRestoreAutoErased = async () => {
    setIsRestoring(true);
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    try {
      const res = await restoreAutoErasedData();
      if (res.success) {
        playSound('success', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
      }
    } catch {
      showToast('Cloud auto-recovery failed', 'error');
    } finally {
      setIsRestoring(false);
    }
  };

  const handleExportBackup = () => {
    exportBackupJson();
    showToast('Exporting backup JSON', 'info');
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      const text = event.target?.result as string;
      const success = await importBackupJson(text);
      if (success) {
        showToast('Backup imported successfully', 'success');
      } else {
        showToast('Invalid backup file', 'error');
      }
    };
    reader.readAsText(file);
  };

  const currentSubjectObj = subjects.find((s) => s.id === filterSubject);
  const currentSubFolderObj = subFolders.find((sf) => sf.id === filterSubFolder);

  // Color punches for subjects & subfolders glass frosted UI
  const subjectColors: Record<string, { bg: string; border: string; text: string; glow: string }> = {
    physics: { bg: 'from-blue-600/20 to-indigo-600/20', border: 'border-blue-500/50', text: 'text-blue-300', glow: 'shadow-[0_0_20px_rgba(59,130,246,0.35)]' },
    chemistry: { bg: 'from-emerald-600/20 to-teal-600/20', border: 'border-emerald-500/50', text: 'text-emerald-300', glow: 'shadow-[0_0_20px_rgba(16,185,129,0.35)]' },
    biology: { bg: 'from-rose-600/20 to-pink-600/20', border: 'border-rose-500/50', text: 'text-rose-300', glow: 'shadow-[0_0_20px_rgba(244,63,94,0.35)]' },
    maths: { bg: 'from-amber-600/20 to-orange-600/20', border: 'border-amber-500/50', text: 'text-amber-300', glow: 'shadow-[0_0_20px_rgba(245,158,11,0.35)]' },
    english: { bg: 'from-purple-600/20 to-fuchsia-600/20', border: 'border-purple-500/50', text: 'text-purple-300', glow: 'shadow-[0_0_20px_rgba(168,85,247,0.35)]' },
    social: { bg: 'from-cyan-600/20 to-sky-600/20', border: 'border-cyan-500/50', text: 'text-cyan-300', glow: 'shadow-[0_0_20px_rgba(6,182,212,0.35)]' },
    hindi: { bg: 'from-orange-600/20 to-amber-600/20', border: 'border-orange-500/50', text: 'text-orange-300', glow: 'shadow-[0_0_20px_rgba(249,115,22,0.35)]' },
    mps_works: { bg: 'from-violet-600/20 to-purple-600/20', border: 'border-violet-500/50', text: 'text-violet-300', glow: 'shadow-[0_0_20px_rgba(139,92,246,0.35)]' }
  };

  const subFolderColors: Record<string, { bg: string; border: string; text: string; glow: string }> = {
    lecture: { bg: 'from-blue-600/20 to-cyan-600/20', border: 'border-blue-400/50', text: 'text-blue-300', glow: 'shadow-[0_0_20px_rgba(59,130,246,0.35)]' },
    notes: { bg: 'from-emerald-600/20 to-teal-600/20', border: 'border-emerald-400/50', text: 'text-emerald-300', glow: 'shadow-[0_0_20px_rgba(16,185,129,0.35)]' },
    dpp: { bg: 'from-amber-600/20 to-yellow-600/20', border: 'border-amber-400/50', text: 'text-amber-300', glow: 'shadow-[0_0_20px_rgba(245,158,11,0.35)]' },
    acp: { bg: 'from-purple-600/20 to-indigo-600/20', border: 'border-purple-400/50', text: 'text-purple-300', glow: 'shadow-[0_0_20px_rgba(168,85,247,0.35)]' },
    module: { bg: 'from-rose-600/20 to-pink-600/20', border: 'border-rose-400/50', text: 'text-rose-300', glow: 'shadow-[0_0_20px_rgba(244,63,94,0.35)]' },
    test: { bg: 'from-cyan-600/20 to-sky-600/20', border: 'border-cyan-400/50', text: 'text-cyan-300', glow: 'shadow-[0_0_20px_rgba(6,182,212,0.35)]' }
  };

  // Key Management Handlers & Instant Downloads
  const handleBulkGenerate = async () => {
    if (!confirm('Sync and upload all 20,000 SA-PRO (28-Day) keys + 3 Special (1-Hr) keys to Firebase Realtime Database in chunks?')) return;
    setIsGeneratingKeys(true);
    setGenProgress('Starting upload of 20,003 keys to Firebase Realtime Database...');
    playSound('click', soundEnabled);
    try {
      const result = await uploadAll20000KeysToRTDB((text) => setGenProgress(text));
      if (result.success) {
        showToast(result.message, 'success');
        playSound('success', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
      } else {
        showToast(result.message, 'error');
      }
    } catch (e: any) {
      showToast('Error syncing keys: ' + (e?.message || 'Unknown error'), 'error');
    } finally {
      setIsGeneratingKeys(false);
      setGenProgress('');
    }
  };

  const handleDownloadTxt = () => {
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    downloadKeysAsTxt();
    showToast('Downloaded 20,000 keys TXT file successfully!', 'success');
  };

  const handleDownloadCsv = () => {
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    downloadKeysAsCsv();
    showToast('Exported 20,000 keys CSV spreadsheet!', 'success');
  };

  const handleDownloadJson = () => {
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    downloadKeysAsJson();
    showToast('Exported full keys JSON backup!', 'success');
  };

  const handleCopyUnused = async () => {
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    const res = await copyUnusedKeysToClipboard(50);
    showToast(`Copied ${res.copied} fresh unused keys to clipboard!`, 'success');
  };

  const handleRegenerateNewBatch = () => {
    if (!confirm('Generate a brand new batch of 20,000 unique keys? Existing activated keys will remain preserved.')) return;
    playSound('click', soundEnabled);
    const newSeed = Date.now();
    const { keysMap } = generate20000KeyCollection(newSeed);
    setAllAdminKeysCache(keysMap);
    showToast('Generated 20,000 BRAND NEW keys successfully!', 'success');
    playSound('success', soundEnabled);
    triggerHaptic('success', hapticsEnabled);
  };

  const handleSyncStarterKeys = async () => {
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    try {
      showToast('Syncing starter keys to Firebase RTDB...', 'info');
      await seedStarterKeysToRTDB();
      const { keysMap } = get20000Keys();
      setAllAdminKeysCache(keysMap);
      showToast('20,000 keys initialized & synchronized with Firebase RTDB!', 'success');
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
    } catch {
      showToast('Failed to sync starter keys', 'error');
    }
  };

  const [isResettingLibrary, setIsResettingLibrary] = useState(false);
  const handleResetToDefaultLibrary = async () => {
    if (!confirm('Reset all materials back to the full default catalog across all subjects? Any deleted core files will be restored.')) return;
    setIsResettingLibrary(true);
    playSound('click', soundEnabled);
    try {
      const res = await resetToDefaultLibrary();
      if (res.success) {
        playSound('success', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
      }
    } catch {
      showToast('Failed to reset library', 'error');
    } finally {
      setIsResettingLibrary(false);
    }
  };

  const handleResetKey = async (keyCode: string) => {
    try {
      await resetSingleKey(keyCode);
      setAllAdminKeysCache((prev) => ({
        ...prev,
        [keyCode]: {
          ...(prev[keyCode] || { type: '28_DAYS', durationMs: 2419200000 }),
          isUsed: false,
          boundDevice: '',
          activatedAt: 0,
          expiresAt: 0
        }
      }));
      showToast(`Key "${keyCode}" reset to Unused`, 'success');
      playSound('pop', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
    } catch {
      showToast('Failed to reset key', 'error');
    }
  };

  const handleCopyKey = (keyCode: string) => {
    try {
      navigator.clipboard.writeText(keyCode);
      setCopiedKey(keyCode);
      showToast(`Copied ${keyCode} to clipboard`, 'info');
      playSound('pop', soundEnabled);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {}
  };

  // Stats calculation for RTDB keys
  const allKeyEntries = Object.entries(allAdminKeysCache);
  const now = Date.now();
  const totalKeysCount = allKeyEntries.length;
  let unusedKeysCount = 0;
  let usedKeysCount = 0;
  let expiredKeysCount = 0;

  allKeyEntries.forEach(([_, info]) => {
    if (!info.isUsed) {
      unusedKeysCount++;
    } else if (now >= info.expiresAt) {
      expiredKeysCount++;
    } else {
      usedKeysCount++;
    }
  });

  const filteredKeyEntries = allKeyEntries.filter(([code, info]) => {
    const isSpecial = SPECIAL_1HR_KEYS.includes(code);
    if (filterStatus === 'SPECIAL' && !isSpecial) return false;

    let status: 'UNUSED' | 'USED' | 'EXPIRED' = 'UNUSED';
    if (info.isUsed) {
      status = now >= info.expiresAt ? 'EXPIRED' : 'USED';
    }
    if (filterStatus !== 'ALL' && filterStatus !== 'SPECIAL' && status !== filterStatus) return false;
    if (searchKey.trim()) {
      const q = searchKey.toLowerCase();
      if (!code.toLowerCase().includes(q) && !(info.boundDevice || '').toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });

  const pageSize = 50;
  const totalPages = Math.max(1, Math.ceil(filteredKeyEntries.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const displayedEntries = filteredKeyEntries.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-6 pb-20 md:pb-12 max-w-6xl mx-auto select-none font-bold animate-fadeIn">
      {/* Top Header & Fast Live Action Strip */}
      <div className="rounded-3xl border border-white/10 bg-[#080d20]/80 backdrop-blur-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-72 h-72 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none" />
        <div className="flex items-center gap-3 relative z-10">
          <button
            onClick={onSwitchToLiveMode}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/15 bg-slate-900/90 text-xs font-black text-slate-300 hover:text-white hover:border-cyan-400 transition cursor-pointer active:scale-95 shadow-lg"
          >
            <ArrowLeft className="w-4 h-4 text-cyan-400" />
            <span>App View</span>
          </button>
          <div>
            <h1 className="text-base sm:text-lg font-black text-white flex items-center gap-2 uppercase tracking-wide">
              <Shield className="w-5 h-5 text-cyan-400" />
              <span>Admin Management Portal</span>
            </h1>
            <p className="text-[11px] text-slate-400 font-semibold mt-0.5">
              Upload study materials with dynamic conditional subfolder selection.
            </p>
          </div>
        </div>

        {/* Quick Power Actions */}
        <div className="flex flex-wrap items-center gap-2 relative z-10">
          <button
            onClick={handleBroadcast}
            disabled={isBroadcasting}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-cyan-400/40 bg-cyan-500/20 text-cyan-300 text-xs font-black hover:bg-cyan-500/30 transition cursor-pointer disabled:opacity-50 shadow-md active:scale-95"
            title="Broadcast and sync all current study materials to real-time cloud"
          >
            <UploadCloud className="w-4 h-4 text-cyan-400" />
            <span>{isBroadcasting ? 'Syncing...' : 'Sync Cloud'}</span>
          </button>

          <button
            onClick={handleRestoreAutoErased}
            disabled={isRestoring}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-400/50 bg-emerald-500/25 text-emerald-300 text-xs font-black hover:bg-emerald-500/35 transition cursor-pointer disabled:opacity-50 shadow-md active:scale-95"
            title="Restores all automatically erased data from real-time cloud database. Files deleted manually by developer can never be restored."
          >
            <RotateCcw className={`w-4 h-4 text-emerald-400 ${isRestoring ? 'animate-spin' : ''}`} />
            <span>{isRestoring ? 'Restoring Live...' : 'Restore Auto-Erased Data'}</span>
          </button>

          <button
            onClick={handleResetToDefaultLibrary}
            disabled={isResettingLibrary}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-400/50 bg-amber-500/20 text-amber-300 text-xs font-black hover:bg-amber-500/30 transition cursor-pointer disabled:opacity-50 shadow-md active:scale-95"
            title="Reloads complete default materials catalog across all subjects (English, Hindi, SST, IT, Math, Physics, Chemistry, Biology, MPS Works, Marathon, Exclusive)"
          >
            <Database className="w-4 h-4 text-amber-400" />
            <span>{isResettingLibrary ? 'Reloading...' : 'Reload All Subjects Data'}</span>
          </button>

          <button
            onClick={handleExportBackup}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/15 bg-slate-900/90 text-slate-300 text-xs font-black hover:text-white transition cursor-pointer shadow-md active:scale-95"
          >
            <Download className="w-4 h-4" />
            <span>Backup</span>
          </button>

          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/15 bg-slate-900/90 text-slate-300 text-xs font-black hover:text-white transition cursor-pointer shadow-md active:scale-95"
          >
            <Sparkles className="w-4 h-4 text-purple-400" />
            <span>Import</span>
          </button>
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleImportBackup}
            accept=".json"
            className="hidden"
          />

          <button
            onClick={() => {
              logoutAdmin();
              onSwitchToLiveMode();
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-500/40 bg-rose-500/20 text-rose-300 text-xs font-black hover:bg-rose-500/30 transition cursor-pointer shadow-md active:scale-95"
          >
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* Real-time Cloud Data Sync & Auto-Recovery Banner (Lifetime Free Cloud Database) */}
      <div className="rounded-3xl border border-emerald-500/30 bg-gradient-to-r from-emerald-950/40 via-cyan-950/30 to-[#080d20] p-4 sm:p-5 backdrop-blur-xl shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shadow-inner">
            <Database className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-black text-white uppercase tracking-wide">
                Real-Time Cloud Data Sync & Auto-Recovery
              </h2>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-mono font-bold border border-emerald-500/40 shadow-xs">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>Lifetime Free Cloud Database Active</span>
              </span>
            </div>
            <p className="text-xs text-slate-300 font-semibold leading-relaxed">
              If data automatically gets erased from the app due to cache clearing or storage resets, click the restore button to bring it all back live. 
              <span className="text-amber-300 font-bold ml-1">
                🛡️ Note: Files deleted manually by the developer can NEVER be restored (manual deletion protection).
              </span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRestoreAutoErased}
          disabled={isRestoring}
          className="shrink-0 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs shadow-lg shadow-emerald-600/30 active:scale-95 transition cursor-pointer disabled:opacity-50"
        >
          <RotateCcw className={`w-4 h-4 ${isRestoring ? 'animate-spin' : ''}`} />
          <span>{isRestoring ? 'Restoring Live...' : 'Restore Auto-Erased Data'}</span>
        </button>
      </div>

      {/* Mode Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-2">
        <button
          onClick={() => {
            setActiveAdminTab('materials');
            playSound('pop', soundEnabled);
          }}
          className={`px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider transition cursor-pointer flex items-center gap-2 shadow-lg ${
            activeAdminTab === 'materials'
              ? 'bg-cyan-500 text-slate-950 font-black shadow-[0_0_20px_rgba(6,182,212,0.4)]'
              : 'bg-slate-900/80 text-slate-300 hover:text-white border border-white/10 backdrop-blur-md'
          }`}
        >
          <Plus className="w-4 h-4" />
          <span>Upload Study Material</span>
        </button>

        <button
          onClick={() => {
            setActiveAdminTab('live_classes');
            playSound('pop', soundEnabled);
          }}
          className={`px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider transition cursor-pointer flex items-center gap-2 shadow-lg ${
            activeAdminTab === 'live_classes'
              ? 'bg-gradient-to-r from-red-500 to-rose-600 text-white font-black shadow-[0_0_20px_rgba(244,63,94,0.5)]'
              : 'bg-slate-900/80 text-slate-300 hover:text-white border border-white/10 backdrop-blur-md'
          }`}
        >
          <Radio className="w-4 h-4 text-red-400 animate-pulse" />
          <span>Live Classes &amp; Broadcast</span>
        </button>

        <button
          onClick={() => {
            setActiveAdminTab('reorder');
            playSound('pop', soundEnabled);
          }}
          className={`px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider transition cursor-pointer flex items-center gap-2 shadow-lg ${
            activeAdminTab === 'reorder'
              ? 'bg-cyan-500 text-slate-950 font-black shadow-[0_0_20px_rgba(6,182,212,0.4)]'
              : 'bg-slate-900/80 text-slate-300 hover:text-white border border-white/10 backdrop-blur-md'
          }`}
        >
          <GripVertical className="w-4 h-4" />
          <span>Reorder &amp; Manage Content</span>
        </button>

        <button
          onClick={() => {
            setActiveAdminTab('keys');
            playSound('pop', soundEnabled);
          }}
          className={`px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider transition cursor-pointer flex items-center gap-2 shadow-lg ${
            activeAdminTab === 'keys'
              ? 'bg-amber-400 text-slate-950 font-black shadow-[0_0_20px_rgba(251,191,36,0.4)]'
              : 'bg-slate-900/80 text-slate-300 hover:text-white border border-white/10 backdrop-blur-md'
          }`}
        >
          <Key className="w-4 h-4" />
          <span>SA-PRO Keys (20,000 RTDB Generator)</span>
        </button>
      </div>

      {/* ============================================================== */}
      {/* TAB: LIVE CLASSES & BROADCAST CONTROL                          */}
      {/* ============================================================== */}
      {activeAdminTab === 'live_classes' && (
        <AdminLiveClassesManager
          subjects={subjects}
          soundEnabled={soundEnabled}
          hapticsEnabled={hapticsEnabled}
          showToast={showToast}
        />
      )}

      {/* ============================================================== */}
      {/* TAB 1: ADD NEW STUDY MATERIAL                                 */}
      {/* ============================================================== */}
      {activeAdminTab === 'materials' && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-white/15 bg-[#080d20]/90 backdrop-blur-2xl p-5 sm:p-8 shadow-2xl relative overflow-hidden">
            <div className="absolute -top-32 -left-32 w-80 h-80 rounded-full bg-blue-500/15 blur-3xl pointer-events-none" />
            <div className="absolute -bottom-32 -right-32 w-80 h-80 rounded-full bg-purple-500/15 blur-3xl pointer-events-none" />

            <div className="flex items-center justify-between mb-6 border-b border-white/10 pb-4 relative z-10">
              <h2 className="text-base font-black text-white uppercase tracking-wider flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 shadow-md">
                  <Plus className="w-5 h-5 text-cyan-400" />
                </div>
                <span>Upload New Study Material or Video Lecture</span>
              </h2>
            </div>

            <form onSubmit={handleAddMaterial} className="space-y-6 relative z-10">
              {/* Title */}
              <div className="space-y-1.5">
                <label className="text-xs text-slate-300 font-black uppercase tracking-wider">Material Title *</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Light Reflection & Refraction - Lecture 01"
                  className="w-full rounded-2xl border border-white/15 bg-slate-900/80 backdrop-blur-xl px-4 py-3 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none shadow-inner"
                />
              </div>

              {/* SUBJECT SELECTOR CARDS */}
              <div className="space-y-2.5">
                <label className="text-xs text-slate-300 font-black uppercase tracking-wider flex items-center gap-1.5">
                  <FolderOpen className="w-4 h-4 text-cyan-400" />
                  <span>Select Subject Folder *</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {subjects.map((sub) => {
                    const isSelected = newSubjectId === sub.id;
                    const colorStyle = subjectColors[sub.id] || subjectColors.physics;
                    return (
                      <div
                        key={sub.id}
                        onClick={() => {
                          setNewSubjectId(sub.id);
                          playSound('pop', soundEnabled);
                          triggerHaptic('light', hapticsEnabled);
                        }}
                        className={`group relative flex flex-col items-center justify-center p-4 rounded-2xl border cursor-pointer transition-all duration-300 backdrop-blur-xl ${
                          isSelected
                            ? `bg-gradient-to-br ${colorStyle.bg} ${colorStyle.border} ${colorStyle.glow} scale-[1.02]`
                            : 'bg-slate-900/60 border-white/10 hover:border-white/30 hover:bg-slate-800/80'
                        }`}
                      >
                        <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/40 to-transparent opacity-60 rounded-t-2xl pointer-events-none" />
                        
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`text-xs sm:text-sm font-black uppercase tracking-wide ${isSelected ? colorStyle.text : 'text-white group-hover:text-cyan-300'}`}>
                            {sub.title}
                          </span>
                        </div>

                        {isSelected && (
                          <div className="absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-full bg-cyan-400 text-slate-950 shadow-md">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* CONDITIONAL SUBFOLDER SELECTOR CARDS */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-slate-300 font-black uppercase tracking-wider flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-purple-400" />
                    <span>Select Category Folder for {newSubjectId.toUpperCase()} *</span>
                  </label>
                  <span className="text-[10px] font-mono text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded border border-amber-500/30">
                    {newSubjectId === 'maths' ? 'ACP hidden for Maths' : ['physics', 'chemistry', 'biology'].includes(newSubjectId) ? 'Module hidden for Science' : ['english', 'social', 'hindi'].includes(newSubjectId) ? 'ACP & Module hidden' : 'All folders available'}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {availableSubFolders.map((sf) => {
                    const isSelected = newSubFolderId === sf.id;
                    const sfColor = subFolderColors[sf.id] || subFolderColors.lecture;
                    return (
                      <div
                        key={sf.id}
                        onClick={() => {
                          setNewSubFolderId(sf.id);
                          playSound('pop', soundEnabled);
                          triggerHaptic('light', hapticsEnabled);
                        }}
                        className={`group relative flex items-center gap-3 p-3.5 rounded-2xl border cursor-pointer transition-all duration-300 backdrop-blur-xl ${
                          isSelected
                            ? `bg-gradient-to-br ${sfColor.bg} ${sfColor.border} ${sfColor.glow} scale-[1.02]`
                            : 'bg-slate-900/60 border-white/10 hover:border-white/30 hover:bg-slate-800/80'
                        }`}
                      >
                        <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/40 to-transparent opacity-60 rounded-t-2xl pointer-events-none" />
                        
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5 border border-white/10 text-white shadow-inner">
                          {sf.id === 'lecture' ? <Video className="w-5 h-5 text-blue-400" /> : <FileText className="w-5 h-5 text-rose-400" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className={`text-xs sm:text-sm font-black uppercase tracking-wide truncate ${isSelected ? sfColor.text : 'text-white'}`}>
                            {sf.title}
                          </p>
                          <p className="text-[10px] font-mono text-slate-400 truncate">Folder ID: {sf.id}</p>
                        </div>

                        {isSelected && (
                          <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cyan-400 text-slate-950 shadow-md">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Drive or Video URL */}
              <div className="space-y-1.5">
                <label className="text-xs text-slate-300 font-black uppercase tracking-wider">Drive / Video URL *</label>
                <input
                  type="url"
                  required
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder="https://drive.google.com/file/d/... or YouTube URL"
                  className="w-full rounded-2xl border border-white/15 bg-slate-900/80 backdrop-blur-xl px-4 py-3 text-xs text-white placeholder-slate-500 font-mono focus:border-cyan-400 focus:outline-none shadow-inner"
                />
              </div>

              {/* Add Image Option via Google Files / Device File Picker */}
              <div className="space-y-3 p-4 sm:p-5 rounded-3xl border border-amber-500/40 bg-gradient-to-br from-amber-950/30 via-amber-900/20 to-slate-950/80 backdrop-blur-xl shadow-xl relative overflow-hidden">
                <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-amber-400/50 to-transparent pointer-events-none" />
                
                <div className="flex items-center justify-between">
                  <label className="text-xs text-amber-300 font-black uppercase tracking-wider flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-amber-400" />
                    <span>Add Image (Lecture DP Profile Picture)</span>
                  </label>
                  <span className="text-[10px] font-mono font-bold text-amber-300 bg-amber-500/20 px-2.5 py-0.5 rounded-lg border border-amber-500/30 shadow-sm">
                    Google Files / Device Selection
                  </span>
                </div>

                <input
                  type="file"
                  ref={lectureDpInputRef}
                  accept="image/*"
                  onChange={(e) => handleImageFileSelect(e, false)}
                  className="hidden"
                />

                {newThumbnailUrl ? (
                  <div className="flex items-center justify-between gap-3 p-3 rounded-2xl border border-amber-400/40 bg-slate-950/90 backdrop-blur-md">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <img
                        src={newThumbnailUrl}
                        alt="Selected DP Preview"
                        className="w-12 h-12 rounded-xl object-cover border border-amber-400/60 shrink-0 shadow-lg"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-black text-amber-300">Selected Image Ready!</p>
                        <p className="text-[10px] font-mono text-slate-400 truncate">Assigned to this video&apos;s DP profile picture</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => lectureDpInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-300 text-xs font-bold transition cursor-pointer"
                      >
                        Change
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewThumbnailUrl('')}
                        className="p-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 transition cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => lectureDpInputRef.current?.click()}
                    className="w-full flex items-center justify-center gap-2 py-4 px-5 rounded-2xl border-2 border-dashed border-amber-400/50 hover:border-amber-400 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 hover:text-white text-xs font-black uppercase tracking-wider transition cursor-pointer active:scale-95 shadow-md"
                  >
                    <UploadCloud className="w-5 h-5 text-amber-400" />
                    <span>Select Image from Google Files / Device Storage</span>
                  </button>
                )}

                <p className="text-[11px] text-slate-300 font-semibold leading-relaxed">
                  💡 <span className="text-amber-300 font-bold">Note:</span> This image appears strictly as the lecture/video profile picture (DP). Folder DPs remain untouched.
                </p>
              </div>

              {/* Exclusive Content Only: Auto-Recognize Thumbnail From Video File */}
              {newSubjectId === 'exclusive_content' && (
                <div className="space-y-3 p-4 sm:p-5 rounded-3xl border-2 border-pink-500/50 bg-gradient-to-br from-pink-950/40 via-purple-950/30 to-slate-950/90 backdrop-blur-xl shadow-xl relative overflow-hidden">
                  <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-pink-400 to-transparent pointer-events-none" />
                  
                  <div className="flex items-center justify-between">
                    <label className="text-xs text-pink-300 font-black uppercase tracking-wider flex items-center gap-2">
                      <Film className="w-4 h-4 text-pink-400" />
                      <span>Exclusive Content: Auto-Recognize Thumbnail From Video</span>
                    </label>
                    <span className="text-[10px] font-mono font-bold text-pink-300 bg-pink-500/20 px-2.5 py-0.5 rounded-lg border border-pink-500/40">
                      Exclusive Video Feature
                    </span>
                  </div>

                  <input
                    type="file"
                    ref={exclusiveVideoInputRef}
                    accept="video/*"
                    onChange={handleExclusiveVideoSelect}
                    className="hidden"
                  />

                  <button
                    type="button"
                    onClick={() => exclusiveVideoInputRef.current?.click()}
                    disabled={isExtractingFrame}
                    className="w-full flex items-center justify-center gap-2.5 py-3.5 px-4 rounded-2xl bg-gradient-to-r from-pink-600/30 via-purple-600/30 to-pink-600/30 hover:from-pink-600/40 hover:to-purple-600/40 border border-pink-500/60 text-white text-xs font-black uppercase tracking-wider transition cursor-pointer active:scale-95 shadow-md disabled:opacity-50"
                  >
                    <Video className={`w-4 h-4 text-pink-400 ${isExtractingFrame ? 'animate-spin' : ''}`} />
                    <span>{isExtractingFrame ? 'Recognizing & Extracting Video Frame...' : '🎥 Select Video File to Auto-Extract Thumbnail'}</span>
                  </button>

                  {extractedVideoName && (
                    <p className="text-[10px] text-pink-300 font-mono">
                      Active Video File: {extractedVideoName}
                    </p>
                  )}

                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    ✨ <strong>Auto-Recognizer:</strong> Select any MP4/WebM video file from your device, and the system will automatically seek into the lecture, capture the high-resolution frame, and set it as the official cover thumbnail!
                  </p>
                </div>
              )}

              {/* Chapter & Size */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs text-slate-300 font-black uppercase tracking-wider">Chapter Name</label>
                  <input
                    type="text"
                    value={newChapter}
                    onChange={(e) => setNewChapter(e.target.value)}
                    placeholder="e.g. Chapter 01"
                    className="w-full rounded-2xl border border-white/15 bg-slate-900/80 backdrop-blur-xl px-4 py-3 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none shadow-inner"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-slate-300 font-black uppercase tracking-wider">File Size / Duration</label>
                  <input
                    type="text"
                    value={newSize}
                    onChange={(e) => setNewSize(e.target.value)}
                    placeholder="e.g. 2.4 MB or 45 Min"
                    className="w-full rounded-2xl border border-white/15 bg-slate-900/80 backdrop-blur-xl px-4 py-3 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none shadow-inner"
                  />
                </div>
              </div>

              {/* Submit Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full flex items-center justify-center gap-2.5 py-4 rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-black uppercase tracking-wider transition active:scale-95 cursor-pointer disabled:opacity-50 shadow-[0_0_25px_rgba(6,182,212,0.5)]"
                >
                  <Plus className="w-5 h-5 stroke-[3]" />
                  <span>{isSubmitting ? 'Uploading Study Material...' : 'Upload Study Material Now'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Existing Materials List */}
          <div className="rounded-3xl border border-white/15 bg-[#080d20]/90 backdrop-blur-2xl p-5 sm:p-6 shadow-2xl space-y-4">
            <h3 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-2">
              <FileText className="w-4 h-4 text-cyan-400" />
              <span>Existing Uploaded Materials &amp; Lecture DPs ({studyMaterials.length})</span>
            </h3>

            <input
              type="file"
              ref={editDpInputRef}
              accept="image/*"
              onChange={(e) => handleImageFileSelect(e, true)}
              className="hidden"
            />

            <div className="divide-y divide-white/5 max-h-[420px] overflow-y-auto pr-1">
              {studyMaterials.slice(0, 50).map((mat) => (
                <div key={mat.id} className="py-3 flex items-center justify-between gap-3 px-2 rounded-xl hover:bg-white/5 transition">
                  <div className="min-w-0 flex items-center gap-3">
                    {mat.thumbnailUrl ? (
                      <img
                        src={mat.thumbnailUrl}
                        alt={mat.title}
                        className="w-10 h-10 rounded-xl object-cover border border-amber-400/40 shrink-0 shadow-sm"
                      />
                    ) : mat.type === 'video' ? (
                      <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0 text-cyan-400">
                        <Video className="w-4 h-4" />
                      </div>
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0 text-rose-400">
                        <FileText className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-black text-white truncate">{mat.title}</p>
                      <p className="text-[10px] text-slate-400 font-mono truncate">
                        {mat.subjectId.toUpperCase()} • {(mat.subFolderId || 'general').toUpperCase()}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => {
                        setEditingMaterialForDp(mat);
                        editDpInputRef.current?.click();
                      }}
                      className="p-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-400 transition cursor-pointer shadow-sm"
                      title="Change Lecture DP Image"
                    >
                      <ImageIcon className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => {
                        if (confirm(`Delete "${mat.title}"?`)) {
                          deleteStudyMaterial(mat.id);
                          showToast('Deleted item', 'info');
                        }
                      }}
                      className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-400 transition cursor-pointer shadow-sm"
                      title="Delete item"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: REORDER & MANAGE CONTENT                               */}
      {/* ============================================================== */}
      {activeAdminTab === 'reorder' && (
        <div className="space-y-5">
          <div className="rounded-3xl border border-white/15 bg-[#080d20]/90 backdrop-blur-2xl p-5 shadow-2xl space-y-4">
            <h3 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-cyan-400" />
              <span>Filter Category to Reorder</span>
            </h3>

            <div className="space-y-2">
              <label className="text-[11px] text-slate-400 font-bold uppercase">Subject Filter</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {subjects.map((sub) => {
                  const isSelected = filterSubject === sub.id;
                  const cStyle = subjectColors[sub.id] || subjectColors.physics;
                  return (
                    <button
                      key={sub.id}
                      onClick={() => {
                        setFilterSubject(sub.id);
                        playSound('pop', soundEnabled);
                      }}
                      className={`p-3 rounded-2xl border text-left transition backdrop-blur-xl ${
                        isSelected
                          ? `bg-gradient-to-br ${cStyle.bg} ${cStyle.border} ${cStyle.text} font-black shadow-md`
                          : 'bg-slate-900/60 border-white/10 text-slate-300 hover:text-white hover:bg-slate-800/80'
                      }`}
                    >
                      <p className="text-xs uppercase tracking-wide truncate">{sub.title}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[11px] text-slate-400 font-bold uppercase">Category Filter</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {subFolders.map((sf) => {
                  const isSelected = filterSubFolder === sf.id;
                  const sfCol = subFolderColors[sf.id] || subFolderColors.lecture;
                  return (
                    <button
                      key={sf.id}
                      onClick={() => {
                        setFilterSubFolder(sf.id);
                        playSound('pop', soundEnabled);
                      }}
                      className={`p-3 rounded-2xl border text-left transition backdrop-blur-xl ${
                        isSelected
                          ? `bg-gradient-to-br ${sfCol.bg} ${sfCol.border} ${sfCol.text} font-black shadow-md`
                          : 'bg-slate-900/60 border-white/10 text-slate-300 hover:text-white hover:bg-slate-800/80'
                      }`}
                    >
                      <p className="text-xs uppercase tracking-wide truncate">{sf.title}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between px-2">
            <span className="text-xs text-slate-300 font-black uppercase tracking-wider">
              {currentSubjectObj?.title} • {currentSubFolderObj?.title} ({reorderList.length} items)
            </span>
            {hasReorderChanges && (
              <button
                onClick={handleSaveReorder}
                disabled={isPublishingOrder}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black uppercase tracking-wider transition cursor-pointer shadow-[0_0_20px_rgba(16,185,129,0.4)]"
              >
                <Save className="w-4 h-4" />
                <span>{isPublishingOrder ? 'Saving...' : 'Save Reorder Sequence'}</span>
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            {reorderList.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 rounded-3xl border border-white/10 bg-[#080d20]/90 backdrop-blur-2xl shadow-xl">
                No materials found in this category.
              </div>
            ) : (
              reorderList.map((mat, index) => (
                <div
                  key={mat.id}
                  draggable
                  onDragStart={(e) => handleDragStart(e, index)}
                  onDragOver={(e) => handleDragOver(e, index)}
                  onDragEnd={handleDragEnd}
                  className={`p-4 rounded-2xl border flex items-center justify-between gap-3 bg-[#0a0f1d]/90 backdrop-blur-xl transition cursor-move shadow-lg ${
                    draggingIndex === index
                      ? 'border-cyan-400 opacity-60 scale-[0.99]'
                      : 'border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="text-xs font-mono font-bold text-slate-500 w-6 text-center">
                      #{index + 1}
                    </span>
                    <GripVertical className="w-4 h-4 text-slate-500 shrink-0" />

                    {mat.thumbnailUrl ? (
                      <img
                        src={mat.thumbnailUrl}
                        alt={mat.title}
                        className="w-10 h-10 rounded-xl object-cover border border-amber-400/40 shrink-0 shadow-sm"
                      />
                    ) : mat.type === 'video' ? (
                      <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0 text-cyan-400">
                        <Video className="w-4 h-4" />
                      </div>
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0 text-rose-400">
                        <FileText className="w-4 h-4" />
                      </div>
                    )}

                    <div className="min-w-0">
                      <p className="text-xs font-black text-white truncate">{mat.title}</p>
                      <p className="text-[10px] text-slate-400 font-mono truncate">{mat.chapter}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => handleMoveUp(index)}
                      disabled={index === 0}
                      className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30 transition cursor-pointer"
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleMoveDown(index)}
                      disabled={index === reorderList.length - 1}
                      className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30 transition cursor-pointer"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => {
                        if (confirm(`Delete "${mat.title}"?`)) {
                          deleteStudyMaterial(mat.id);
                          showToast('Deleted item', 'info');
                        }
                      }}
                      className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-400 transition cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 3: SA-PRO 20,000 REALTIME DATABASE KEY MANAGEMENT PORTAL   */}
      {/* ============================================================== */}
      {activeAdminTab === 'keys' && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-white/15 bg-[#080d20]/90 backdrop-blur-2xl p-5 sm:p-8 shadow-2xl relative overflow-hidden">
            <div className="absolute -top-32 -left-32 w-80 h-80 rounded-full bg-amber-500/15 blur-3xl pointer-events-none" />
            <div className="absolute -bottom-32 -right-32 w-80 h-80 rounded-full bg-emerald-500/15 blur-3xl pointer-events-none" />

            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 border-b border-white/10 pb-4 relative z-10">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-400 text-xs font-black uppercase tracking-wider">
                  <span>Firebase Realtime Database</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2 mt-1">
                  <span>⚡ SA-PRO Key Management Admin Portal</span>
                </h2>
                <p className="text-xs text-slate-400 font-medium max-w-xl">
                  Manage 20,000 SA-PRO (28-Day) keys + 3 Special 1-Hour keys with strict 1-Device-Per-Key anti-proxy locking and auto-expiration.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    playSound('pop', soundEnabled);
                    showToast('Live connection active with /access_keys', 'info');
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 text-xs font-mono font-bold"
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                  <span>RTDB Live Monitor</span>
                </button>
              </div>
            </div>

            {/* 4 Live Dashboard Stats Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6 relative z-10">
              <div className="p-4 rounded-2xl border border-white/10 bg-[#0f172a]/80 text-center shadow-lg">
                <span className="text-xs text-slate-400 uppercase font-black tracking-wider block mb-1">
                  Total Keys
                </span>
                <span className="text-2xl sm:text-3xl font-black text-white font-mono">
                  {totalKeysCount.toLocaleString()}
                </span>
              </div>

              <div className="p-4 rounded-2xl border border-emerald-500/30 bg-emerald-950/20 text-center shadow-lg">
                <span className="text-xs text-emerald-400 uppercase font-black tracking-wider block mb-1">
                  Unused (Available)
                </span>
                <span className="text-2xl sm:text-3xl font-black text-emerald-400 font-mono">
                  {unusedKeysCount.toLocaleString()}
                </span>
              </div>

              <div className="p-4 rounded-2xl border border-blue-500/30 bg-blue-950/20 text-center shadow-lg">
                <span className="text-xs text-blue-400 uppercase font-black tracking-wider block mb-1">
                  Active / Used
                </span>
                <span className="text-2xl sm:text-3xl font-black text-blue-400 font-mono">
                  {usedKeysCount.toLocaleString()}
                </span>
              </div>

              <div className="p-4 rounded-2xl border border-rose-500/30 bg-rose-950/20 text-center shadow-lg">
                <span className="text-xs text-rose-400 uppercase font-black tracking-wider block mb-1">
                  Expired Keys
                </span>
                <span className="text-2xl sm:text-3xl font-black text-rose-400 font-mono">
                  {expiredKeysCount.toLocaleString()}
                </span>
              </div>
            </div>

            {/* Dedicated Exclusive Content 3-Hour Temporary Keys Showcase Card */}
            <div className="mb-6 p-5 rounded-3xl border-2 border-pink-500/50 bg-gradient-to-br from-pink-950/40 via-purple-950/30 to-slate-950/90 backdrop-blur-xl relative z-10 shadow-2xl space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-pink-500/20">
                <div className="flex items-start sm:items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-pink-500/20 text-pink-300 border border-pink-500/40 font-bold text-sm shadow-inner">
                    🔐
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-pink-300 uppercase tracking-wide flex flex-wrap items-center gap-2">
                      <span>Exclusive Content Folders — 3-Hour Temporary Key Codes</span>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono bg-pink-500/20 border border-pink-400/40 text-pink-200 font-bold">
                        3-Hr Auto Expire
                      </span>
                    </h3>
                    <p className="text-xs text-slate-300 font-semibold mt-0.5 leading-relaxed">
                      Temporary key codes developed specifically for Exclusive Content Folders (Corn & Leaks). Gives users exactly 3 Hours (10,800,000 ms) temporary access upon entry.
                    </p>
                  </div>
                </div>
              </div>

              {/* Developer Custom Key Creator Input */}
              <div className="flex flex-col sm:flex-row items-center gap-2 bg-slate-900/80 p-3 rounded-2xl border border-pink-500/30">
                <input
                  type="text"
                  value={newExclusiveKeyInput}
                  onChange={(e) => setNewExclusiveKeyInput(e.target.value)}
                  placeholder="Create Custom 3-Hour Key Code (e.g. EXCL-3HR-PHYSICS)"
                  className="flex-1 w-full bg-black/60 border border-pink-500/40 rounded-xl px-3.5 py-2 text-xs font-mono font-bold text-white placeholder-slate-500 focus:outline-none focus:border-pink-400"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newExclusiveKeyInput.trim()) {
                      showToast('Please enter a key code string', 'error');
                      return;
                    }
                    saveCustomExclusiveKey(newExclusiveKeyInput);
                    setCustomExclusiveKeysList(getCustomExclusiveKeys());
                    setNewExclusiveKeyInput('');
                    showToast('New 3-Hour Exclusive Access Key created!', 'success');
                    playSound('success', soundEnabled);
                    triggerHaptic('success', hapticsEnabled);
                  }}
                  className="w-full sm:w-auto px-4 py-2 rounded-xl bg-gradient-to-r from-pink-500 to-rose-600 hover:from-pink-400 hover:to-rose-500 text-white font-black text-xs uppercase tracking-wider shadow-md transition cursor-pointer active:scale-95 shrink-0"
                >
                  + Add 3-Hour Key
                </button>
              </div>

              {/* 3-Hour Temporary Keys Grid */}
              <div className="space-y-2">
                <span className="text-xs font-black uppercase text-pink-300/80 tracking-wider block">
                  Active 3-Hour Temporary Access Keys ({DEFAULT_3HR_EXCLUSIVE_KEYS.length + customExclusiveKeysList.length})
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {[...DEFAULT_3HR_EXCLUSIVE_KEYS, ...customExclusiveKeysList].map((code) => (
                    <div
                      key={code}
                      className="p-3 rounded-xl border border-pink-500/30 bg-slate-900/90 flex items-center justify-between gap-2 shadow-sm"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-black text-pink-300 text-xs sm:text-sm truncate block">
                          {code}
                        </span>
                        <span className="inline-block mt-0.5 px-2 py-0.5 rounded text-[9px] font-black uppercase bg-pink-500/20 text-pink-300 border border-pink-500/40">
                          ⏱️ 3-Hr Access Key
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleCopyKey(code)}
                        className="px-2.5 py-1.5 rounded-lg bg-pink-500/20 hover:bg-pink-500/30 border border-pink-500/40 text-pink-200 text-xs font-bold transition cursor-pointer flex items-center gap-1 active:scale-95 shrink-0"
                      >
                        {copiedKey === code ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>Copy</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Master Keys Section */}
              <div className="pt-2 border-t border-pink-500/20 space-y-2">
                <span className="text-xs font-black uppercase text-purple-300/80 tracking-wider block">
                  Master Access Passcodes (Unlimited Access)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {MASTER_EXCLUSIVE_KEYS.map((code) => (
                    <div
                      key={code}
                      className="p-3 rounded-xl border border-purple-500/30 bg-slate-900/90 flex items-center justify-between gap-2 shadow-sm"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-black text-purple-300 text-xs truncate block">
                          {code}
                        </span>
                        <span className="inline-block mt-0.5 px-2 py-0.5 rounded text-[9px] font-black uppercase bg-purple-500/20 text-purple-300 border border-purple-500/40">
                          👑 Master Code
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleCopyKey(code)}
                        className="px-2.5 py-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-200 text-xs font-bold transition cursor-pointer flex items-center gap-1 active:scale-95 shrink-0"
                      >
                        {copiedKey === code ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>Copy</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Special 1-Hour Keys Showcase Card */}
            <div className="mb-6 p-4 rounded-2xl border border-amber-500/30 bg-amber-950/20 backdrop-blur-xl relative z-10">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold text-xs">
                    ⏱️
                  </span>
                  <div>
                    <h3 className="text-xs sm:text-sm font-black text-amber-300 uppercase tracking-wide">
                      3 Special 1-Hour Emergency Access Keys
                    </h3>
                    <p className="text-[11px] text-slate-400">Strictly 1 Hour (3,600,000 ms) duration from first activation</p>
                  </div>
                </div>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300">
                  Fixed Codes
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {SPECIAL_1HR_KEYS.map((code) => {
                  const info = allAdminKeysCache[code];
                  const isUsed = info?.isUsed;
                  const isExpired = isUsed && now >= (info?.expiresAt || 0);
                  const isBound = isUsed && !isExpired;

                  return (
                    <div
                      key={code}
                      className="p-3 rounded-xl border border-white/10 bg-slate-900/90 flex items-center justify-between gap-2 shadow-inner"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-black text-amber-400 text-xs sm:text-sm truncate">
                            {code}
                          </span>
                        </div>
                        <span
                          className={`inline-block mt-1 px-2 py-0.5 rounded text-[9px] font-black uppercase border ${
                            !isUsed
                              ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                              : isBound
                              ? 'bg-blue-500/20 text-blue-400 border-blue-500/40'
                              : 'bg-rose-500/20 text-rose-400 border-rose-500/40'
                          }`}
                        >
                          {!isUsed ? 'Unused' : isBound ? 'Active (Bound)' : 'Expired'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopyKey(code)}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-bold transition cursor-pointer flex items-center gap-1 active:scale-95"
                          title="Copy Key"
                        >
                          {copiedKey === code ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>Copy</span>
                        </button>
                        {isUsed && (
                          <button
                            type="button"
                            onClick={() => handleResetKey(code)}
                            className="px-2 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-[10px] font-black transition cursor-pointer"
                            title="Reset to Unused"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Powerhouse Instant Download & Distribution Toolbar */}
            <div className="mb-6 p-4 rounded-2xl border border-white/10 bg-slate-900/60 backdrop-blur-xl relative z-10 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Download className="w-4 h-4 text-emerald-400" />
                  <span>Instant Export &amp; Student Distribution (20,000 Keys)</span>
                </span>
                <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/15 px-2.5 py-0.5 rounded-full border border-emerald-500/30 font-bold">
                  Ready to Distribute
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {/* 1. Download TXT */}
                <button
                  type="button"
                  onClick={handleDownloadTxt}
                  className="p-3 rounded-xl bg-gradient-to-br from-emerald-600/30 to-teal-700/30 hover:from-emerald-600/40 hover:to-teal-700/40 border border-emerald-500/50 text-white font-bold text-xs flex flex-col items-center justify-center gap-1 text-center transition cursor-pointer active:scale-95 shadow-md"
                  title="Download all 20,000 keys as plain text file (1 per line)"
                >
                  <Download className="w-4 h-4 text-emerald-400" />
                  <span className="font-black text-emerald-200">Download .TXT</span>
                  <span className="text-[10px] text-slate-400 font-mono">1 Key Per Line</span>
                </button>

                {/* 2. Download CSV */}
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="p-3 rounded-xl bg-gradient-to-br from-blue-600/30 to-indigo-700/30 hover:from-blue-600/40 hover:to-indigo-700/40 border border-blue-500/50 text-white font-bold text-xs flex flex-col items-center justify-center gap-1 text-center transition cursor-pointer active:scale-95 shadow-md"
                  title="Export all keys with columns into CSV spreadsheet"
                >
                  <FileText className="w-4 h-4 text-blue-400" />
                  <span className="font-black text-blue-200">Export .CSV</span>
                  <span className="text-[10px] text-slate-400 font-mono">Spreadsheet</span>
                </button>

                {/* 3. Download JSON */}
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="p-3 rounded-xl bg-gradient-to-br from-purple-600/30 to-violet-700/30 hover:from-purple-600/40 hover:to-violet-700/40 border border-purple-500/50 text-white font-bold text-xs flex flex-col items-center justify-center gap-1 text-center transition cursor-pointer active:scale-95 shadow-md"
                  title="Export database json file"
                >
                  <Database className="w-4 h-4 text-purple-400" />
                  <span className="font-black text-purple-200">Export .JSON</span>
                  <span className="text-[10px] text-slate-400 font-mono">Full Schema</span>
                </button>

                {/* 4. Copy 50 Unused */}
                <button
                  type="button"
                  onClick={handleCopyUnused}
                  className="p-3 rounded-xl bg-gradient-to-br from-amber-600/30 to-orange-700/30 hover:from-amber-600/40 hover:to-orange-700/40 border border-amber-500/50 text-white font-bold text-xs flex flex-col items-center justify-center gap-1 text-center transition cursor-pointer active:scale-95 shadow-md"
                  title="Quick copy 50 unused keys to clipboard for WhatsApp/Telegram"
                >
                  <Copy className="w-4 h-4 text-amber-400" />
                  <span className="font-black text-amber-200">Copy 50 Keys</span>
                  <span className="text-[10px] text-slate-400 font-mono">To Clipboard</span>
                </button>

                {/* 5. Sync to RTDB */}
                <button
                  type="button"
                  onClick={handleBulkGenerate}
                  disabled={isGeneratingKeys}
                  className="p-3 rounded-xl bg-gradient-to-br from-cyan-600/30 to-sky-700/30 hover:from-cyan-600/40 hover:to-sky-700/40 border border-cyan-500/50 text-white font-bold text-xs flex flex-col items-center justify-center gap-1 text-center transition cursor-pointer active:scale-95 disabled:opacity-50 shadow-md"
                  title="Upload all 20,000 keys to Firebase Realtime Database in chunks"
                >
                  <Cloud className={`w-4 h-4 text-cyan-400 ${isGeneratingKeys ? 'animate-spin' : ''}`} />
                  <span className="font-black text-cyan-200">{isGeneratingKeys ? 'Uploading...' : 'Sync to RTDB'}</span>
                  <span className="text-[10px] text-slate-400 font-mono">Chunked Push</span>
                </button>

                {/* 6. Regenerate Brand New 20,000 Batch */}
                <button
                  type="button"
                  onClick={handleRegenerateNewBatch}
                  className="p-3 rounded-xl bg-gradient-to-br from-rose-600/30 to-pink-700/30 hover:from-rose-600/40 hover:to-pink-700/40 border border-rose-500/50 text-white font-bold text-xs flex flex-col items-center justify-center gap-1 text-center transition cursor-pointer active:scale-95 shadow-md"
                  title="Generate a brand new batch of 20,000 keys"
                >
                  <RefreshCw className="w-4 h-4 text-rose-400" />
                  <span className="font-black text-rose-200">New 20k Batch</span>
                  <span className="text-[10px] text-slate-400 font-mono">Roll Fresh Keys</span>
                </button>
              </div>
            </div>

            {/* Generation Progress Indicator */}
            {genProgress && (
              <div className="p-3.5 mb-4 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-mono font-bold flex items-center gap-2 animate-pulse">
                <RefreshCw className="w-4 h-4 animate-spin text-amber-400" />
                <span>{genProgress}</span>
              </div>
            )}

            {/* Search and Filters Strip */}
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between mb-4 relative z-10">
              <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
                <span>Total Catalog: <strong className="text-white">{totalKeysCount.toLocaleString()}</strong></span>
                <span>•</span>
                <span>Filtered: <strong className="text-amber-400">{filteredKeyEntries.length.toLocaleString()}</strong></span>
              </div>

              <div className="flex flex-1 items-center gap-2 max-w-lg">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchKey}
                    onChange={(e) => {
                      setSearchKey(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="Search key code (e.g. SA-PRO- or DSlegend)..."
                    className="w-full rounded-xl border border-white/10 bg-[#0f172a] pl-9 pr-8 py-2.5 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none font-mono"
                  />
                  {searchKey && (
                    <button
                      type="button"
                      onClick={() => setSearchKey('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={filterStatus}
                  onChange={(e) => {
                    setFilterStatus(e.target.value as any);
                    setCurrentPage(1);
                  }}
                  className="rounded-xl border border-white/10 bg-[#0f172a] px-3 py-2.5 text-xs text-white focus:border-amber-400 focus:outline-none font-bold"
                >
                  <option value="ALL">All Keys (20,003)</option>
                  <option value="UNUSED">Unused Only</option>
                  <option value="USED">Active / Bound</option>
                  <option value="EXPIRED">Expired</option>
                  <option value="SPECIAL">Special 1-Hr (3)</option>
                </select>
              </div>
            </div>

            {/* Keys Table Container (Virtual/Paginated rendering so browser doesn't lag) */}
            <div className="overflow-x-auto rounded-2xl border border-white/10 bg-slate-950/70 shadow-inner relative z-10">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-white/10 bg-slate-900/90 text-slate-400 font-mono uppercase text-[11px]">
                    <th className="p-3.5">Key Code</th>
                    <th className="p-3.5">Validity Type</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5">Bound Device Name</th>
                    <th className="p-3.5">Expires At</th>
                    <th className="p-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 font-sans">
                  {displayedEntries.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-400">
                        {totalKeysCount === 0 ? (
                          <div className="space-y-2">
                            <Key className="w-8 h-8 text-slate-600 mx-auto" />
                            <p>No keys in Firebase Realtime Database yet.</p>
                            <p className="text-[11px] text-slate-500">
                              Click &quot;Generate 20,000 SA-PRO Keys&quot; above to initialize the database.
                            </p>
                          </div>
                        ) : (
                          'No matching keys found.'
                        )}
                      </td>
                    </tr>
                  ) : (
                    displayedEntries.map(([keyCode, info]) => {
                      let status: 'UNUSED' | 'USED' | 'EXPIRED' = 'UNUSED';
                      if (info.isUsed) {
                        status = now >= info.expiresAt ? 'EXPIRED' : 'USED';
                      }

                      const badgeStyles =
                        status === 'UNUSED'
                          ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                          : status === 'USED'
                          ? 'bg-blue-500/20 text-blue-400 border-blue-500/40'
                          : 'bg-rose-500/20 text-rose-400 border-rose-500/40';

                      const isSpecial = SPECIAL_1HR_KEYS.includes(keyCode);

                      return (
                        <tr key={keyCode} className="hover:bg-white/[0.03] transition-colors">
                          <td className="p-3.5 font-mono font-bold text-white flex items-center gap-2">
                            <span className={isSpecial ? 'text-amber-400' : 'text-slate-100'}>
                              {keyCode}
                            </span>
                            {isSpecial && (
                              <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                1-Hr Special
                              </span>
                            )}
                          </td>
                          <td className="p-3.5">
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-300">
                              {info.type === '1_HOUR' ? '⏱️ 1 Hour' : '📅 28 Days'}
                            </span>
                          </td>
                          <td className="p-3.5">
                            <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${badgeStyles}`}>
                              {status}
                            </span>
                          </td>
                          <td className="p-3.5 font-mono text-slate-300 max-w-[200px] truncate" title={info.boundDevice || 'None'}>
                            {info.boundDevice || <span className="text-slate-600">— Not Bound</span>}
                          </td>
                          <td className="p-3.5 font-mono text-[11px] text-slate-400">
                            {info.expiresAt && info.expiresAt > 0
                              ? new Date(info.expiresAt).toLocaleString()
                              : 'Not Activated'}
                          </td>
                          <td className="p-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleCopyKey(keyCode)}
                                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white transition cursor-pointer"
                                title="Copy Key Code"
                              >
                                {copiedKey === keyCode ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                              {info.isUsed && (
                                <button
                                  type="button"
                                  onClick={() => handleResetKey(keyCode)}
                                  className="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-[10px] font-black transition cursor-pointer"
                                  title="Reset key to unused state"
                                >
                                  Reset
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {filteredKeyEntries.length > 0 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-4 text-xs font-mono text-slate-400 relative z-10">
                <div>
                  Showing {Math.min((safePage - 1) * pageSize + 1, filteredKeyEntries.length)} -{' '}
                  {Math.min(safePage * pageSize, filteredKeyEntries.length)} of {filteredKeyEntries.length.toLocaleString()} matching keys
                </div>

                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                  <button
                    type="button"
                    onClick={() => setCurrentPage(1)}
                    disabled={safePage <= 1}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-white disabled:opacity-30 transition cursor-pointer text-[11px]"
                    title="First Page"
                  >
                    « First
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={safePage <= 1}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-white disabled:opacity-40 transition cursor-pointer text-[11px]"
                  >
                    Prev
                  </button>

                  <div className="flex items-center gap-1 px-2 font-mono text-white text-[11px]">
                    <span>Page</span>
                    <input
                      type="number"
                      min={1}
                      max={totalPages}
                      value={safePage}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        if (!isNaN(val) && val >= 1 && val <= totalPages) {
                          setCurrentPage(val);
                        }
                      }}
                      className="w-14 px-1.5 py-1 text-center bg-slate-950 border border-amber-400/40 rounded-lg text-amber-300 font-bold focus:outline-none"
                    />
                    <span>/ {totalPages}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={safePage >= totalPages}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-white disabled:opacity-40 transition cursor-pointer text-[11px]"
                  >
                    Next
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentPage(totalPages)}
                    disabled={safePage >= totalPages}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-white disabled:opacity-30 transition cursor-pointer text-[11px]"
                    title="Last Page"
                  >
                    Last »
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
