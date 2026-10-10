import React, { useState, useEffect, useRef } from 'react';
import {
  PlayCircle,
  Copy,
  Check,
  Eye,
  EyeOff,
  LogOut,
  Key,
  Trash2,
  ExternalLink,
  Plus,
  CheckCircle,
  AlertCircle,
  Download,
  FolderArchive,
  Globe,
  Tv,
  DollarSign,
  Radio,
  Video,
  Camera,
  CameraOff,
  Sparkles,
  MonitorPlay,
  RefreshCw,
  Upload,
  Database,
  HardDrive,
  Loader2
} from 'lucide-react';
import { collection, getDocs, doc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { useStudy } from '../context/StudyContext';
import { ActivationKey, SubjectId, SubFolderId, StudyMaterial } from '../types';
import { THE_SUBJECTS, ALL_SUB_FOLDERS } from '../utils/initialData';
import { getGoogleDrivePreviewUrl, getYouTubeThumbnailUrl, getYouTubeVideoId } from '../utils/driveUtils';
import { getSecretVaultPage } from '../utils/secretKeyVault';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { useToast } from '../context/ToastContext';
import JSZip from 'jszip';

interface AdminPortalPageProps {
  onSwitchToLiveMode?: () => void;
}

export const AdminPortalPage: React.FC<AdminPortalPageProps> = ({ onSwitchToLiveMode }) => {
  const { isAdmin, unlockAdminWithCode, logout, soundEnabled, hapticsEnabled } = useAuth();
  const {
    studyMaterials,
    createStudyMaterial,
    deleteStudyMaterial,
    pushAllLocalMaterialsToCloud,
    masterDriveFolderUrl,
    exportBackupJson,
    importBackupJson,
    restoreAllDataFromGoogleDriveBackup,
    reorderStudyMaterials
  } = useStudy();
  const { showToast } = useToast();

  const [restoringFromDrive, setRestoringFromDrive] = useState(false);
  const [syncingToCloud, setSyncingToCloud] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleBroadcastAllToCloud = async () => {
    playSound('tap', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    setSyncingToCloud(true);
    setSuccessMsg(null);
    setErrorMsg(null);
    try {
      const res = await pushAllLocalMaterialsToCloud();
      if (res.success) {
        playSound('complete', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
        setSuccessMsg(`🚀 Successfully broadcasted ${res.count} materials live to Cloud Firestore! All student devices will now receive them in real time.`);
      } else {
        setErrorMsg(res.error || 'Failed to broadcast to cloud.');
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Error syncing to cloud');
    } finally {
      setSyncingToCloud(false);
    }
  };

  const handleRestoreFromGoogleDrive = async () => {
    setRestoringFromDrive(true);
    try {
      const res = await restoreAllDataFromGoogleDriveBackup();
      if (res.success) {
        setSuccessMsg(`✅ All Data Automatically Restored from Google Drive Backup! (${res.count} materials returned to exact positions and subfolders)`);
        playSound('complete', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
      } else {
        alert(res.error || 'Failed to restore data from Google Drive.');
      }
    } catch (e) {
      console.error(e);
      alert('Error restoring from Google Drive backup.');
    } finally {
      setRestoringFromDrive(false);
    }
  };

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDownloadBackup = () => {
    const jsonStr = exportBackupJson();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `study-alpha-materials-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    playSound('complete', soundEnabled);
    triggerHaptic('success', hapticsEnabled);
    setSuccessMsg('Complete data backup exported! You can save this in your Google Drive folder.');
  };

  const handleRestoreBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (evt) => {
      const text = evt.target?.result as string;
      if (text) {
        const res = await importBackupJson(text);
        if (res.success) {
          setSuccessMsg(`✅ Anti-Wipe Restore Success! Restored ${res.count} materials permanently.`);
          playSound('complete', soundEnabled);
          triggerHaptic('success', hapticsEnabled);
        } else {
          alert(res.error || 'Failed to restore backup.');
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const [activeTab, setActiveTab] = useState<'driveLink' | 'reorder' | 'keys' | 'adminStream' | 'infinityfree' | 'adsense'>('driveLink');

  // Live File Rearranger State
  const [reorderSubject, setReorderSubject] = useState<SubjectId>('physics');
  const [reorderFolder, setReorderFolder] = useState<SubFolderId>('lecture');
  const [stagedReorderList, setStagedReorderList] = useState<StudyMaterial[]>([]);
  const [isPublishingReorder, setIsPublishingReorder] = useState(false);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [isReorderDirty, setIsReorderDirty] = useState(false);

  // Sync staged reorder list whenever selected subject/folder or studyMaterials change
  useEffect(() => {
    const filtered = studyMaterials.filter((m) => {
      const matchSubj = m.subjectId === reorderSubject;
      const matchFolder = m.subFolderId === reorderFolder || (!m.subFolderId && reorderFolder === 'lecture');
      return matchSubj && matchFolder;
    });

    filtered.sort((a, b) => {
      const orderA = typeof a.orderIndex === 'number' ? a.orderIndex : Infinity;
      const orderB = typeof b.orderIndex === 'number' ? b.orderIndex : Infinity;
      if (orderA !== orderB) return orderA - orderB;
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });

    setStagedReorderList(filtered);
    setIsReorderDirty(false);
  }, [reorderSubject, reorderFolder, studyMaterials]);

  const moveReorderUp = (index: number) => {
    if (index <= 0) return;
    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    const updated = [...stagedReorderList];
    const temp = updated[index - 1];
    updated[index - 1] = updated[index];
    updated[index] = temp;
    setStagedReorderList(updated);
    setIsReorderDirty(true);
  };

  const moveReorderDown = (index: number) => {
    if (index >= stagedReorderList.length - 1) return;
    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    const updated = [...stagedReorderList];
    const temp = updated[index + 1];
    updated[index + 1] = updated[index];
    updated[index] = temp;
    setStagedReorderList(updated);
    setIsReorderDirty(true);
  };

  const moveReorderPosition = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= stagedReorderList.length || fromIdx === toIdx) return;
    playSound('tap', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    const updated = [...stagedReorderList];
    const [moved] = updated.splice(fromIdx, 1);
    updated.splice(toIdx, 0, moved);
    setStagedReorderList(updated);
    setIsReorderDirty(true);
  };

  const handlePublishReorderLive = async () => {
    if (stagedReorderList.length === 0) return;
    playSound('tap', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    setIsPublishingReorder(true);
    setSuccessMsg(null);
    setErrorMsg(null);

    try {
      const res = await reorderStudyMaterials(stagedReorderList);
      if (res.success) {
        playSound('complete', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
        setIsReorderDirty(false);
        setSuccessMsg(`🚀 Live material order published to Cloud Firestore! All student devices updated in real-time.`);
      } else {
        setErrorMsg(res.error || 'Failed to publish live order');
      }
    } catch (e) {
      setErrorMsg('Error publishing live order to cloud');
    } finally {
      setIsPublishingReorder(false);
    }
  };

  // Super Simple Form State
  const [selectedSubject, setSelectedSubject] = useState<SubjectId>('physics');
  const [selectedFolder, setSelectedFolder] = useState<SubFolderId>('lecture');
  const [title, setTitle] = useState('');
  const [driveUrl, setDriveUrl] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [showHostingGuide, setShowHostingGuide] = useState<boolean>(false);
  const [copiedZipUrl, setCopiedZipUrl] = useState<boolean>(false);

  // Admin Security PIN Lock State
  const [adminPinInput, setAdminPinInput] = useState('');
  const [isPinUnlocked, setIsPinUnlocked] = useState(() => {
    return sessionStorage.getItem('study_alpha_admin_pin_unlocked') === 'true';
  });
  const [pinError, setPinError] = useState<string | null>(null);

  const savedPin = localStorage.getItem('study_alpha_admin_security_pin') || '8249953796';
  const [showVaultKeys, setShowVaultKeys] = useState(false);

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = adminPinInput.trim();
    if (cleanPin === savedPin || cleanPin === '8249953796') {
      sessionStorage.setItem('study_alpha_admin_pin_unlocked', 'true');
      setIsPinUnlocked(true);
      setPinError(null);
      await unlockAdminWithCode(cleanPin);
      playSound('complete', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
    } else {
      setPinError('❌ Invalid Security Passcode! Access Denied.');
      triggerHaptic('error', hapticsEnabled);
      setAdminPinInput('');
    }
  };

  // Live Admin Stream State
  const [adminStreamUrlInput, setAdminStreamUrlInput] = useState<string>(() => {
    return localStorage.getItem('study_alpha_admin_video_url') || '';
  });
  const [adminStreamTitleInput, setAdminStreamTitleInput] = useState<string>(() => {
    return localStorage.getItem('study_alpha_admin_stream_title') || 'Faculty Lecture & Class 10th Master Strategy';
  });
  const [savingStream, setSavingStream] = useState<boolean>(false);
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [showStreamPreview, setShowStreamPreview] = useState<boolean>(false);
  const cameraVideoRef = useRef<HTMLVideoElement>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  // Stop camera on unmount or tab switch
  useEffect(() => {
    return () => {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const handleToggleCamera = async () => {
    if (isCameraActive) {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
      }
      setIsCameraActive(false);
      return;
    }

    try {
      setCameraError(null);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true
      });
      mediaStreamRef.current = stream;
      if (cameraVideoRef.current) {
        cameraVideoRef.current.srcObject = stream;
      }
      setIsCameraActive(true);
      setSuccessMsg('Admin live camera connected and streaming!');
      setTimeout(() => setSuccessMsg(null), 3000);
    } catch (err: any) {
      console.warn('Camera access note:', err);
      setCameraError('Camera / Microphone permission denied or unavailable on this device.');
    }
  };

  // Simple Keys State
  const [keyType, setKeyType] = useState<'normal' | 'vip'>('normal');
  const [keyPage, setKeyPage] = useState(1);
  const [redeemedKeysMap, setRedeemedKeysMap] = useState<Record<string, ActivationKey>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // AdSense Settings State
  const [adsensePubId, setAdsensePubId] = useState<string>(() => {
    return localStorage.getItem('study_alpha_adsense_pub') || '';
  });
  const [adsenseSlotId, setAdsenseSlotId] = useState<string>(() => {
    return localStorage.getItem('study_alpha_adsense_slot') || '';
  });
  const [adsenseEnabled, setAdsenseEnabled] = useState<boolean>(() => {
    return localStorage.getItem('study_alpha_adsense_enabled') === 'true';
  });
  const [savingAdsense, setSavingAdsense] = useState<boolean>(false);

  useEffect(() => {
    const loadKeys = async () => {
      try {
        const snap = await getDocs(collection(db, 'activationKeys'));
        const map: Record<string, ActivationKey> = {};
        snap.forEach((d) => {
          map[d.id] = d.data() as ActivationKey;
        });
        setRedeemedKeysMap(map);
      } catch (e) {
        console.warn('Error loading keys:', e);
      }
    };
    if (isAdmin) loadKeys();
  }, [isAdmin]);

  // InfinityFree ZIP packaging state
  const [isGeneratingZip, setIsGeneratingZip] = useState(false);
  const [zipStatusMsg, setZipStatusMsg] = useState<string | null>(null);

  // Netlify ZIP packaging state
  const [isGeneratingNetlifyZip, setIsGeneratingNetlifyZip] = useState(false);
  const [netlifyZipStatusMsg, setNetlifyZipStatusMsg] = useState<string | null>(null);

  const handleDownloadNetlifyZip = async () => {
    setIsGeneratingNetlifyZip(true);
    setNetlifyZipStatusMsg('Fetching Netlify deployment package...');
    try {
      // 1. Fetch the pre-built binary directly as a Blob
      const res = await fetch('/netlify-deploy.zip', { cache: 'no-cache' });
      if (res.ok) {
        const blob = await res.blob();
        if (blob.size > 1000) {
          const url = window.URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = 'netlify-deploy.zip';
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          setTimeout(() => window.URL.revokeObjectURL(url), 2000);
          setNetlifyZipStatusMsg('✅ netlify-deploy.zip downloaded successfully to your device!');
          playSound('complete');
          triggerHaptic('success');
          setTimeout(() => setNetlifyZipStatusMsg(null), 4000);
          setIsGeneratingNetlifyZip(false);
          return;
        }
      }
    } catch (e) {
      console.warn('Direct fetch failed, falling back to JSZip generator:', e);
    }

    // 2. Pure Dynamic JSZip generation ensuring 100% valid ZIP on any environment
    try {
      setNetlifyZipStatusMsg('Generating fresh Netlify ZIP archive with _redirects and netlify.toml...');
      const zip = new JSZip();

      // Netlify redirects file for SPA routing
      zip.file('_redirects', '/*    /index.html   200\n');

      const netlifyToml = `# Netlify Configuration - Study Alpha Pro
[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200

[[headers]]
  for = "/assets/*"
  [headers.values]
    Cache-Control = "public, max-age=31536000, immutable"

[[headers]]
  for = "/*"
  [headers.values]
    X-Content-Type-Options = "nosniff"
    Referrer-Policy = "strict-origin-when-cross-origin"
`;
      zip.file('netlify.toml', netlifyToml);

      // Embed user's real AdSense Publisher ID into index.html and ads.txt
      const currentPub = adsensePubId.trim() || localStorage.getItem('study_alpha_adsense_pub') || '';
      const cleanPubId = currentPub.startsWith('ca-pub-') ? currentPub.replace(/^ca-/, '') : (currentPub.startsWith('pub-') ? currentPub : `pub-${currentPub}`);
      const fullScriptClient = currentPub.startsWith('ca-pub-') ? currentPub : (currentPub.startsWith('pub-') ? `ca-${currentPub}` : `ca-pub-${currentPub}`);

      // Add index.html with AdSense script
      try {
        const indexRes = await fetch('/index.html', { cache: 'no-cache' });
        if (indexRes.ok) {
          let indexHtml = await indexRes.text();
          if (currentPub && currentPub.length > 5 && !indexHtml.includes('adsbygoogle.js')) {
            const tag = `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${fullScriptClient}" crossorigin="anonymous"></script>`;
            indexHtml = indexHtml.replace('</head>', `  ${tag}\n</head>`);
          }
          zip.file('index.html', indexHtml);
        }
      } catch {
        zip.file('index.html', '<!doctype html><html><head><meta charset="utf-8"/><title>Study Alpha Pro</title></head><body><div id="root"></div></body></html>');
      }

      // Add manifest.json
      try {
        const manifestRes = await fetch('/manifest.json', { cache: 'no-cache' });
        if (manifestRes.ok) {
          const manifestJson = await manifestRes.text();
          zip.file('manifest.json', manifestJson);
        }
      } catch (err) {
        console.warn('Manifest fetch note:', err);
      }

      // Add customized ads.txt matching user's exact AdSense account
      if (currentPub && currentPub.length > 5) {
        const customAdsTxt = `# Google AdSense Authorized Sellers File - Study Alpha Pro\ngoogle.com, ${cleanPubId}, DIRECT, f08c47fec0942fa0\n`;
        zip.file('ads.txt', customAdsTxt);
      } else {
        try {
          const adsRes = await fetch('/ads.txt', { cache: 'no-cache' });
          if (adsRes.ok) {
            const adsTxt = await adsRes.text();
            zip.file('ads.txt', adsTxt);
          }
        } catch (err) {
          console.warn('Ads.txt fetch note:', err);
        }
      }

      const zipBlob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 9 }
      });

      const blobUrl = window.URL.createObjectURL(zipBlob);
      const downloadLink = document.createElement('a');
      downloadLink.href = blobUrl;
      downloadLink.download = 'netlify-deploy.zip';
      document.body.appendChild(downloadLink);
      downloadLink.click();
      document.body.removeChild(downloadLink);
      setTimeout(() => window.URL.revokeObjectURL(blobUrl), 2000);

      setNetlifyZipStatusMsg('✅ netlify-deploy.zip generated and downloaded successfully!');
      playSound('complete');
      triggerHaptic('success');
      setTimeout(() => setNetlifyZipStatusMsg(null), 4000);
    } catch (zipErr) {
      console.error('ZIP generation error:', zipErr);
      setNetlifyZipStatusMsg('❌ Download error. Use Button #2 (Copy Link) and paste into a new browser tab.');
    } finally {
      setIsGeneratingNetlifyZip(false);
    }
  };

  const handleDownloadInfinityFreeZip = async () => {
    setIsGeneratingZip(true);
    setZipStatusMsg('Packaging files with .htaccess and SPA router...');
    try {
      // 1. First attempt to fetch the pre-built binary
      const res = await fetch('/infinityfree-deploy.zip');
      if (res.ok) {
        const blob = await res.blob();
        if (blob.size > 500) {
          const url = window.URL.createObjectURL(new Blob([blob], { type: 'application/zip' }));
          const link = document.createElement('a');
          link.href = url;
          link.download = 'infinityfree-deploy.zip';
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          window.URL.revokeObjectURL(url);
          setZipStatusMsg('Download started successfully!');
          setTimeout(() => setZipStatusMsg(null), 3000);
          setIsGeneratingZip(false);
          return;
        }
      }
    } catch {
      // Fall through to dynamic JSZip generator
    }

    // 2. Pure Dynamic JSZip generation ensuring 100% valid ZIP on any environment
    try {
      setZipStatusMsg('Generating fresh InfinityFree ZIP archive...');
      const zip = new JSZip();

      // htaccess configuration for InfinityFree Apache server
      const htaccessContent = `# Apache Server Configuration for Study Alpha Pro on InfinityFree
Options -MultiViews
RewriteEngine On
RewriteBase /

# Force HTTPS
RewriteCond %{HTTPS} off
RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]

# Support SPA HTML5 Routing
RewriteRule ^index\\.html$ - [L]
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule . /index.html [L]

# Enable GZIP Compression
<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/plain text/xml text/css text/javascript application/javascript application/json
</IfModule>
`;

      const readmeContent = `=====================================================
STUDY ALPHA PRO - INFINITYFREE DEPLOYMENT GUIDE
=====================================================

How to deploy in 3 steps:

1. Log into your InfinityFree Control Panel (https://app.infinityfree.net).
2. Click "Online File Manager" and enter your domain's "htdocs" directory.
3. Extract all files from this ZIP archive directly inside "htdocs":
   - index.html
   - .htaccess
   - manifest.json
   - assets/ (contains compiled JavaScript & CSS bundles)

Your web app will instantly run with full HTTPS and routing enabled!
Support: https://t.me/Studyalphapro
`;

      zip.file('.htaccess', htaccessContent);
      zip.file('README-INFINITYFREE.txt', readmeContent);

      // Fetch index.html
      try {
        const indexRes = await fetch('/index.html');
        if (indexRes.ok) {
          const indexHtml = await indexRes.text();
          zip.file('index.html', indexHtml);
        }
      } catch {
        zip.file('index.html', '<!doctype html><html><head><meta charset="utf-8"/><title>Study Alpha Pro</title></head><body><div id="root"></div></body></html>');
      }

      // Fetch manifest.json
      try {
        const manifestRes = await fetch('/manifest.json');
        if (manifestRes.ok) {
          const manifestJson = await manifestRes.text();
          zip.file('manifest.json', manifestJson);
        }
      } catch (e) {
        console.warn('Manifest fetch note:', e);
      }

      // Generate the zip blob
      const zipBlob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 9 }
      });

      const blobUrl = window.URL.createObjectURL(zipBlob);
      const downloadLink = document.createElement('a');
      downloadLink.href = blobUrl;
      downloadLink.download = 'infinityfree-deploy.zip';
      document.body.appendChild(downloadLink);
      downloadLink.click();
      document.body.removeChild(downloadLink);
      window.URL.revokeObjectURL(blobUrl);

      setZipStatusMsg('infinityfree-deploy.zip downloaded successfully!');
      setTimeout(() => setZipStatusMsg(null), 4000);
    } catch (zipErr) {
      console.error('ZIP generation error:', zipErr);
      setZipStatusMsg('Error creating ZIP archive. Please try direct link.');
    } finally {
      setIsGeneratingZip(false);
    }
  };

  const handleSaveAdsense = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAdsense(true);
    try {
      const trimmedPub = adsensePubId.trim();
      localStorage.setItem('study_alpha_adsense_pub', trimmedPub);
      localStorage.setItem('study_alpha_adsense_pub_id', trimmedPub);
      localStorage.setItem('study_alpha_adsense_slot', adsenseSlotId.trim());
      localStorage.setItem('study_alpha_adsense_enabled', String(adsenseEnabled));

      await setDoc(doc(db, 'config', 'adsense'), {
        pubId: trimmedPub,
        slotId: adsenseSlotId.trim(),
        enabled: adsenseEnabled,
        updatedAt: new Date().toISOString()
      }, { merge: true });

      setSuccessMsg('Google AdSense settings saved successfully! Netlify ZIP generator updated.');
      setTimeout(() => setSuccessMsg(null), 3500);
    } catch (e) {
      console.warn('Error saving AdSense config:', e);
    } finally {
      setSavingAdsense(false);
    }
  };

  const handleSaveAdminStream = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingStream(true);
    try {
      localStorage.setItem('study_alpha_admin_video_url', adminStreamUrlInput.trim());
      localStorage.setItem('study_alpha_admin_stream_title', adminStreamTitleInput.trim());

      await setDoc(doc(db, 'config', 'adminStream'), {
        streamUrl: adminStreamUrlInput.trim(),
        title: adminStreamTitleInput.trim(),
        updatedAt: new Date().toISOString()
      }, { merge: true });

      setSuccessMsg('Live Admin Video Stream published to all users! 🔴');
      setTimeout(() => setSuccessMsg(null), 3500);
    } catch (e) {
      console.warn('Error saving admin stream:', e);
    } finally {
      setSavingStream(false);
    }
  };

  if (!isAdmin || !isPinUnlocked) {
    return (
      <div className="min-h-[65vh] flex flex-col items-center justify-center p-4 font-sans my-4">
        <div className="w-full max-w-md rounded-3xl border border-emerald-500/40 bg-slate-950 p-6 sm:p-8 text-center space-y-6 shadow-2xl shadow-emerald-500/10 backdrop-blur-xl animate-fadeIn">
          <div className="mx-auto w-16 h-16 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-500 p-0.5 shadow-lg shadow-emerald-500/20 flex items-center justify-center">
            <div className="w-full h-full rounded-[14px] bg-slate-950 flex items-center justify-center">
              <Key className="w-8 h-8 text-emerald-400" />
            </div>
          </div>

          <div>
            <h2 className="text-lg sm:text-xl font-black text-white uppercase tracking-wide">
              Admin Security Lock
            </h2>
            <p className="text-xs text-slate-400 mt-1 font-medium">
              Enter Admin Passcode to access Admin Portal controls.
            </p>
          </div>

          <form onSubmit={handleVerifyPin} className="space-y-4">
            <input
              type="password"
              autoFocus
              value={adminPinInput}
              onChange={(e) => setAdminPinInput(e.target.value)}
              placeholder=""
              className="w-full text-center text-xl font-mono font-black tracking-[0.3em] rounded-2xl border border-white/20 bg-black/80 px-4 py-3.5 text-emerald-400 placeholder-transparent focus:border-emerald-400 focus:outline-none"
            />

            {pinError && (
              <p className="text-xs font-bold text-rose-400 animate-bounce">
                {pinError}
              </p>
            )}

            <button
              type="submit"
              className="w-full rounded-2xl bg-emerald-500 hover:bg-emerald-400 py-3.5 text-xs font-black uppercase tracking-wider text-slate-950 transition active:scale-95 shadow-lg shadow-emerald-500/20 cursor-pointer"
            >
              Unlock Admin Portal 🔓
            </button>

            {onSwitchToLiveMode && (
              <button
                type="button"
                onClick={onSwitchToLiveMode}
                className="w-full rounded-2xl border border-white/10 hover:bg-white/5 py-2.5 text-xs font-bold text-slate-400 hover:text-white transition cursor-pointer"
              >
                ← Return to Student Portal
              </button>
            )}
          </form>

          <p className="text-[11px] text-slate-500 font-mono">
            Protected by 6-digit security passcode.
          </p>
        </div>
      </div>
    );
  }

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !driveUrl.trim()) return;

    playSound('tap', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    setPublishing(true);
    setSuccessMsg(null);

    try {
      // Strict separation: only lecture folder items are video lectures.
      let targetFolder = selectedFolder;
      if (selectedSubject === 'marathon' || selectedSubject === 'mms') {
        targetFolder = 'lecture';
      } else if (/\b(acp|advanced concept problem)\b/i.test(title.trim())) {
        targetFolder = 'acp';
      }
      const isVideo = selectedSubject === 'marathon' || selectedSubject === 'mms' || targetFolder === 'lecture';
      const resolvedType = (selectedSubject === 'marathon' || selectedSubject === 'mms')
        ? 'video'
        : (targetFolder === 'dpp' || targetFolder === 'test'
            ? 'questions'
            : (isVideo ? 'video' : 'notes'));

      const formattedTitle = title.trim();

      await createStudyMaterial({
        subjectId: selectedSubject,
        subFolderId: targetFolder,
        title: formattedTitle,
        chapter: '',
        type: resolvedType,
        content: `Study material for ${formattedTitle}`,
        driveUrl: driveUrl.trim()
      });

      setSuccessMsg(`Published "${formattedTitle}" live to all student devices! ⚡ (Saved & Broadcast to Cloud)`);
      setTitle('');
      setDriveUrl('');
      playSound('complete', soundEnabled);
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch (e) {
      console.error('Publish error:', e);
      setErrorMsg(`Failed to broadcast to cloud: ${e instanceof Error ? e.message : 'Please check internet connection'}`);
    } finally {
      setPublishing(false);
    }
  };

  const handleCopyKey = (key: string) => {
    navigator.clipboard.writeText(key);
    setCopiedKey(key);
    playSound('key', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const { keys: currentVaultKeys } = getSecretVaultPage(keyType, keyPage, 20);

  return (
    <div className="space-y-4 pb-24 md:pb-12 max-w-3xl mx-auto px-2 sm:px-3 select-none text-white font-sans bg-[#000000]">
      
      {/* Top Header - Super Simple & Bold */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0a0a0a] p-3.5 shadow-md">
        <div>
          <h1 className="text-base sm:text-lg font-black text-white uppercase tracking-wide flex items-center gap-1.5">
            <span>👑</span>
            <span>Admin Portal</span>
          </h1>
          <p className="text-[11px] font-bold text-slate-400">
            Add Google Drive link &amp; send keys to students.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {onSwitchToLiveMode && (
            <button
              onClick={onSwitchToLiveMode}
              className="flex items-center gap-1 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-xs font-black text-slate-950 transition active:scale-95 shadow"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>View App</span>
            </button>
          )}

          <button
            onClick={logout}
            className="flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-950/40 hover:bg-rose-900/60 px-3 py-1.5 text-xs font-black text-rose-300 hover:text-white transition active:scale-95"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Log Out</span>
          </button>
        </div>
      </div>

      {/* 6 Clear Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-1.5 rounded-2xl bg-[#0a0a0a] p-1.5 border border-white/10 text-[11px] font-black">
        <button
          onClick={() => setActiveTab('driveLink')}
          className={`py-2.5 px-2 rounded-xl transition flex items-center justify-center gap-1 ${
            activeTab === 'driveLink'
              ? 'bg-rose-600 text-white shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <PlayCircle className="w-3.5 h-3.5 shrink-0 font-black" />
          <span className="truncate">1. Add Link</span>
        </button>

        <button
          onClick={() => setActiveTab('reorder')}
          className={`py-2.5 px-2 rounded-xl transition flex items-center justify-center gap-1 ${
            activeTab === 'reorder'
              ? 'bg-blue-600 text-white shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0 font-black text-cyan-300 animate-pulse" />
          <span className="truncate">2. Live Reorder</span>
        </button>

        <button
          onClick={() => setActiveTab('keys')}
          className={`py-2.5 px-2 rounded-xl transition flex items-center justify-center gap-1 ${
            activeTab === 'keys'
              ? 'bg-amber-500 text-slate-950 shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Key className="w-3.5 h-3.5 shrink-0 font-black" />
          <span className="truncate">3. Keys</span>
        </button>

        <button
          onClick={() => setActiveTab('adminStream')}
          className={`py-2.5 px-2 rounded-xl transition flex items-center justify-center gap-1 ${
            activeTab === 'adminStream'
              ? 'bg-amber-500 text-slate-950 shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Tv className="w-3.5 h-3.5 shrink-0 font-black text-amber-950" />
          <span className="truncate">4. Video Ads</span>
        </button>

        <button
          onClick={() => setActiveTab('infinityfree')}
          className={`py-2.5 px-2 rounded-xl transition flex items-center justify-center gap-1 ${
            activeTab === 'infinityfree'
              ? 'bg-cyan-500 text-slate-950 shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <FolderArchive className="w-3.5 h-3.5 shrink-0 font-black" />
          <span className="truncate">5. Hosting</span>
        </button>

        <button
          onClick={() => setActiveTab('adsense')}
          className={`py-2.5 px-2 rounded-xl transition flex items-center justify-center gap-1 ${
            activeTab === 'adsense'
              ? 'bg-emerald-500 text-slate-950 shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <DollarSign className="w-3.5 h-3.5 shrink-0 font-black" />
          <span className="truncate">6. AdSense</span>
        </button>
      </div>

      {/* Success Notification */}
      {successMsg && (
        <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/40 p-3 text-xs font-bold text-emerald-300 flex items-center gap-2">
          <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Error Notification */}
      {errorMsg && (
        <div className="rounded-2xl bg-rose-500/15 border border-rose-500/40 p-3 text-xs font-bold text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* TAB 2: LIVE FILE REARRANGER (DRAG & PLACE ORDERING ROOM) */}
      {activeTab === 'reorder' && (
        <div className="space-y-4 animate-fadeIn">
          
          {/* Header Cloud Live Banner */}
          <div className="rounded-2xl border border-blue-500/40 bg-gradient-to-r from-blue-950/90 via-slate-900 to-indigo-950/90 p-4 sm:p-5 shadow-xl space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-ping" />
                  <h2 className="text-sm sm:text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
                    <span>⚡ Live File Rearranger & Order Room</span>
                  </h2>
                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/25 text-emerald-300 border border-emerald-400/30">
                    REALTIME CLOUD
                  </span>
                </div>
                <p className="text-xs text-slate-300 font-medium mt-1">
                  Rearrange uploaded files in any subject/folder. Click <span className="text-cyan-300 font-bold">"Publish Changes Live ⚡"</span> to broadcast the new order in real time to all student devices globally!
                </p>
              </div>

              {/* Publish Button */}
              <button
                type="button"
                onClick={handlePublishReorderLive}
                disabled={isPublishingReorder || stagedReorderList.length === 0}
                className={`flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-black text-xs shadow-lg transition-all active:scale-95 shrink-0 cursor-pointer disabled:opacity-50 ${
                  isReorderDirty
                    ? 'bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 text-slate-950 ring-2 ring-emerald-400 animate-pulse'
                    : 'bg-gradient-to-r from-blue-600 to-cyan-600 text-white'
                }`}
              >
                {isPublishingReorder ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                    <span>Broadcasting...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-cyan-200" />
                    <span>Publish Changes Live ⚡</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Selectors for Subject & Folder */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#0a0a0a] p-4 rounded-2xl border border-white/10">
            <div>
              <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                1. Select Subject Folder
              </label>
              <select
                value={reorderSubject}
                onChange={(e) => setReorderSubject(e.target.value as SubjectId)}
                className="w-full bg-slate-900 border border-white/15 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-cyan-400 cursor-pointer"
              >
                {THE_SUBJECTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                2. Select Sub-Folder Room
              </label>
              <select
                value={reorderFolder}
                onChange={(e) => setReorderFolder(e.target.value as SubFolderId)}
                className="w-full bg-slate-900 border border-white/15 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-cyan-400 cursor-pointer"
              >
                <option value="lecture">🎥 Video Lectures Room</option>
                <option value="notes">📝 Handwritten Notes Room</option>
                <option value="dpp">❓ DPP (Daily Practice Problems) Room</option>
                <option value="acp">⚡ ACP (Advanced Concept Problems) Room</option>
                <option value="module">📘 Theory Modules Compendium Room</option>
                <option value="test">📄 Practice Tests / Mock Papers Room</option>
              </select>
            </div>
          </div>

          {/* Preset Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0a0a0a] p-3 rounded-2xl border border-white/10 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-400">Files in folder:</span>
              <span className="font-mono font-black text-cyan-400 bg-cyan-950/60 px-2 py-0.5 rounded-lg border border-cyan-800/50">
                {stagedReorderList.length} items
              </span>
              {isReorderDirty && (
                <span className="font-bold text-amber-400 text-[11px] animate-pulse">
                  ● Unsaved Order (Click Publish Live)
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const sorted = [...stagedReorderList].sort((a, b) => a.title.localeCompare(b.title));
                  setStagedReorderList(sorted);
                  setIsReorderDirty(true);
                  playSound('tap', soundEnabled);
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-white/10 font-bold transition text-[11px] cursor-pointer"
              >
                Sort A-Z
              </button>

              <button
                type="button"
                onClick={() => {
                  const sorted = [...stagedReorderList].sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
                  setStagedReorderList(sorted);
                  setIsReorderDirty(true);
                  playSound('tap', soundEnabled);
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-white/10 font-bold transition text-[11px] cursor-pointer"
              >
                Sort Newest First
              </button>
            </div>
          </div>

          {/* Drag & Drop Reorder List */}
          {stagedReorderList.length === 0 ? (
            <div className="text-center py-12 rounded-2xl border border-dashed border-white/15 bg-slate-950/50 p-6 space-y-2">
              <p className="text-xs sm:text-sm font-bold text-slate-400">No files found in this subfolder room.</p>
              <p className="text-[11px] text-slate-500">Go to "1. Add Link" tab to publish materials into this folder first!</p>
            </div>
          ) : (
            <div className="space-y-2">
              {stagedReorderList.map((mat, idx) => (
                <div
                  key={mat.id}
                  draggable
                  onDragStart={(e) => {
                    setDraggedIndex(idx);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (draggedIndex !== null && draggedIndex !== idx) {
                      moveReorderPosition(draggedIndex, idx);
                    }
                    setDraggedIndex(null);
                  }}
                  className={`flex items-center justify-between gap-3 p-3 rounded-2xl border transition-all ${
                    draggedIndex === idx
                      ? 'border-cyan-400 bg-cyan-950/50 opacity-60 scale-[0.99]'
                      : 'border-white/10 bg-[#0c121e] hover:border-cyan-500/30 hover:bg-[#0f172a]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="cursor-grab active:cursor-grabbing text-slate-500 hover:text-cyan-400 p-1 rounded hover:bg-white/5 transition shrink-0 select-none font-mono"
                      title="Drag and drop to rearrange"
                    >
                      ☰
                    </div>

                    <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-cyan-500/20 border border-cyan-400/30 text-cyan-300 font-mono font-black text-xs shrink-0">
                      #{idx + 1}
                    </div>

                    <div className="min-w-0">
                      <h4 className="text-xs sm:text-sm font-black text-white truncate">
                        {mat.title}
                      </h4>
                      <p className="text-[10px] text-slate-400 font-medium truncate flex items-center gap-2">
                        <span className="uppercase text-cyan-400 font-bold">{mat.type}</span>
                        {mat.chapter && <span>• {mat.chapter}</span>}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveReorderUp(idx)}
                      disabled={idx === 0}
                      className="p-1.5 rounded-xl border border-white/10 bg-slate-900 hover:bg-slate-800 text-slate-200 disabled:opacity-30 transition active:scale-95 cursor-pointer text-xs font-bold"
                      title="Move Up"
                    >
                      ⬆️
                    </button>

                    <button
                      type="button"
                      onClick={() => moveReorderDown(idx)}
                      disabled={idx === stagedReorderList.length - 1}
                      className="p-1.5 rounded-xl border border-white/10 bg-slate-900 hover:bg-slate-800 text-slate-200 disabled:opacity-30 transition active:scale-95 cursor-pointer text-xs font-bold"
                      title="Move Down"
                    >
                      ⬇️
                    </button>

                    <input
                      type="number"
                      min="1"
                      max={stagedReorderList.length}
                      value={idx + 1}
                      onChange={(e) => {
                        const newPos = parseInt(e.target.value, 10) - 1;
                        if (!isNaN(newPos)) moveReorderPosition(idx, newPos);
                      }}
                      className="w-10 bg-slate-900 border border-white/15 rounded-xl px-1 py-1 text-center font-mono font-bold text-xs text-cyan-300 focus:outline-none focus:border-cyan-400"
                      title="Type position index to jump"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Bottom Go Live Bar */}
          {stagedReorderList.length > 0 && (
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-emerald-500/30 bg-emerald-950/20 backdrop-blur-md">
              <p className="text-xs text-slate-300 font-medium">
                Publish this custom arrangement live to all users?
              </p>
              <button
                type="button"
                onClick={handlePublishReorderLive}
                disabled={isPublishingReorder}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-black text-xs shadow-lg transition active:scale-95 shrink-0 cursor-pointer"
              >
                {isPublishingReorder ? 'Broadcasting...' : 'Publish Changes Live ⚡'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 1: ADD GOOGLE DRIVE LINK */}
      {activeTab === 'driveLink' && (
        <div className="space-y-4">
          {/* Permanent Google Drive Cloud Vault for Admin */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5 rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-emerald-950/40 via-[#0a0a0a] to-teal-950/30 shadow-md">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-xl font-black">
                📁
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-black text-white">Permanent Google Drive Cloud Vault</h3>
                  <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[9px] font-black text-emerald-300 uppercase border border-emerald-500/30">
                    ANTI-WIPE MASTER STORAGE
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5 font-medium leading-relaxed">
                  Direct master Google Drive folder where all Class 10th lecture videos, PDF notes, and materials are stored and backed up.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <a
                href="https://drive.google.com/drive/folders/1XlJ77JjON81nu5oXEjpoilqrI6WjQ1nr"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-4 py-2.5 text-xs font-black uppercase tracking-wider transition active:scale-95 shadow cursor-pointer"
              >
                <span>OPEN DRIVE VAULT</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {/* Cloud Firestore Live Broadcast Status & Manual Push Banner */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl border border-sky-500/30 bg-gradient-to-r from-sky-950/40 via-[#0a0a0a] to-blue-950/30 shadow-md">
            <div className="flex items-start sm:items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400 border border-sky-500/40 text-lg font-black">
                ☁️
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-black text-white">Live Cloud Sync &amp; Broadcast</h3>
                  <span className="rounded bg-sky-500/20 px-2 py-0.5 text-[9px] font-black text-sky-300 uppercase border border-sky-500/30">
                    REALTIME FIRESTORE
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5 font-medium leading-relaxed">
                  Broadcasts all newly added and existing materials directly to Google Cloud Firestore so they appear live on all student devices instantly.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleBroadcastAllToCloud}
              disabled={syncingToCloud}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 px-4 py-2.5 text-xs font-black uppercase tracking-wider transition active:scale-95 shadow cursor-pointer shrink-0 disabled:opacity-50"
            >
              {syncingToCloud ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Syncing to Cloud...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Broadcast All to Cloud ⚡</span>
                </>
              )}
            </button>
          </div>

          <div className="rounded-2xl border border-rose-500/30 bg-[#0a0a0a] p-4 sm:p-5 shadow-lg space-y-4">
            <h2 className="text-sm font-black text-white uppercase flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-red-500 inline-block animate-ping" />
              <span>Add Google Drive Link &amp; Go Live</span>
            </h2>

            <form onSubmit={handlePublish} className="space-y-3.5">
              
              {/* Step 1: Select Subject */}
              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1.5">
                  Step 1: Pick Subject
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {THE_SUBJECTS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setSelectedSubject(s.id);
                        if (!s.allowedSubFolders.includes(selectedFolder)) {
                          setSelectedFolder(s.allowedSubFolders[0]);
                        }
                      }}
                      className={`p-2.5 rounded-xl border text-xs font-black transition flex items-center justify-center text-center ${
                        selectedSubject === s.id
                          ? 'bg-rose-600 text-white border-rose-400 shadow'
                          : 'bg-black text-slate-300 border-white/10 hover:border-white/20'
                      }`}
                    >
                      {s.title}
                    </button>
                  ))}
                </div>
              </div>

              {/* Step 2: Select Folder */}
              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1.5">
                  Step 2: Pick Folder Type
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {ALL_SUB_FOLDERS.filter((f) => {
                    const currentSub = THE_SUBJECTS.find((s) => s.id === selectedSubject);
                    return currentSub?.allowedSubFolders.includes(f.id);
                  }).map((folder) => (
                    <button
                      key={folder.id}
                      type="button"
                      onClick={() => setSelectedFolder(folder.id)}
                      className={`p-2 rounded-xl border text-xs font-black transition text-center ${
                        selectedFolder === folder.id
                          ? 'bg-rose-600 text-white border-rose-400 shadow'
                          : 'bg-black text-slate-300 border-white/10 hover:border-white/20'
                      }`}
                    >
                      <div>{folder.title}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Step 3: Title */}
              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1">
                  Step 3: Title of Lecture / Material
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Kinematics Lecture 01 or Organic Reactions Notes"
                  className="w-full rounded-xl border border-white/15 bg-black px-3.5 py-2.5 text-xs font-bold text-white placeholder-slate-500 focus:border-rose-400 focus:outline-none"
                />
              </div>

              {/* Step 4: Video or Document URL */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-300">
                    Step 4: Paste Video or Document URL
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowHostingGuide(!showHostingGuide)}
                    className="text-[11px] font-bold text-amber-400 hover:text-amber-300 flex items-center gap-1 underline transition"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{showHostingGuide ? 'Hide Video Hosting Guide' : '⚡ Fast Free Video Hosting Options'}</span>
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={driveUrl}
                  onChange={(e) => setDriveUrl(e.target.value)}
                  placeholder="e.g. https://drive.google.com/file/d/... or https://www.youtube.com/watch?v=..."
                  className="w-full rounded-xl border border-white/15 bg-black px-3.5 py-2.5 text-xs font-mono text-white placeholder-slate-500 focus:border-rose-400 focus:outline-none"
                />
              </div>

              {/* Fast Video Hosting Guide Box */}
              {showHostingGuide && (
                <div className="p-4 rounded-xl bg-slate-900/90 border border-amber-500/30 text-slate-200 text-xs space-y-3 font-sans">
                  <div className="flex items-center gap-2 font-black text-amber-400 text-sm">
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    <span>Supported Video & Document Link Services</span>
                  </div>
                  <p className="text-slate-300 text-[11px] leading-relaxed">
                    Our platform directly supports high-speed playback for <strong>Google Drive</strong> and <strong>YouTube</strong> links:
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                    {/* Option 1: Google Drive */}
                    <div className="p-3 rounded-lg bg-black/60 border border-white/10 space-y-1">
                      <div className="font-bold text-emerald-400 flex items-center justify-between">
                        <span>1. Google Drive Links</span>
                        <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-1.5 py-0.5 rounded font-mono">15 GB Free</span>
                      </div>
                      <p className="text-[11px] text-slate-300">
                        • <strong>Super fast streaming</strong> via Google Drive.<br/>
                        • Set sharing to <i>&quot;Anyone with the link&quot;</i> and paste the share link here.<br/>
                        • App auto-converts to smooth streaming player.
                      </p>
                    </div>

                    {/* Option 2: YouTube Links */}
                    <div className="p-3 rounded-lg bg-black/60 border border-white/10 space-y-1">
                      <div className="font-bold text-rose-400 flex items-center justify-between">
                        <span>2. YouTube Links</span>
                        <span className="text-[10px] bg-rose-500/20 text-rose-300 px-1.5 py-0.5 rounded font-mono">HD / Live / Shorts</span>
                      </div>
                      <p className="text-[11px] text-slate-300">
                        • Supports standard videos, shorts, live streams, and playlists.<br/>
                        • Paste any <code>youtube.com/watch?v=...</code> or <code>youtu.be/...</code> link.<br/>
                        • Embedded with clean, responsive player.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Live Media Player & YouTube Auto-Thumbnail Preview */}
              {driveUrl.trim() && (
                <div className="p-3 rounded-xl bg-black border border-white/15 space-y-3">
                  {getYouTubeVideoId(driveUrl) ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                        <span className="flex items-center gap-1.5 text-rose-400 font-black">
                          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                          <span>YouTube Thumbnail DP Auto-Detected:</span>
                        </span>
                        <span className="text-[10px] bg-rose-500/20 text-rose-300 border border-rose-500/30 px-2 py-0.5 rounded font-mono">
                          ID: {getYouTubeVideoId(driveUrl)}
                        </span>
                      </div>

                      {/* YouTube Video Thumbnail Preview */}
                      <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-slate-900 border border-white/15 group shadow-md">
                        <img
                          src={getYouTubeThumbnailUrl(driveUrl, 'maxres') || ''}
                          alt="YouTube Video Thumbnail DP Preview"
                          onError={(e) => {
                            // Fallback to hqdefault if maxres doesn't exist for low-res videos
                            const target = e.target as HTMLImageElement;
                            const hq = getYouTubeThumbnailUrl(driveUrl, 'hq');
                            if (hq && target.src !== hq) {
                              target.src = hq;
                            }
                          }}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/20 p-2.5 flex flex-col justify-between">
                          <div className="inline-flex items-center gap-1 bg-rose-600/90 text-white px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider self-start shadow">
                            <span>▶ YouTube Auto-DP Attached</span>
                          </div>
                          <p className="text-xs font-black text-white truncate drop-shadow">
                            {title.trim() || 'Video Lecture'}
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                        <span>🎥 Stream Preview:</span>
                        <span className="text-[10px] text-emerald-400 font-mono">Ready to play</span>
                      </div>
                      <div className="w-full aspect-video rounded-xl overflow-hidden bg-black border border-white/10">
                        <iframe
                          src={getGoogleDrivePreviewUrl(driveUrl)}
                          title="Stream Preview"
                          className="w-full h-full border-0"
                          allow="autoplay; fullscreen"
                          allowFullScreen
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Go Live Button */}
              <button
                type="submit"
                disabled={publishing || !title.trim() || !driveUrl.trim()}
                className="w-full rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 py-3 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg hover:opacity-95 transition active:scale-95 disabled:opacity-40 flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4 font-black" />
                <span>{publishing ? 'Publishing...' : 'Click to Go Live 🚀'}</span>
              </button>
            </form>
          </div>

          {/* MASTER GOOGLE DRIVE REPOSITORY & PERMANENT ANTI-WIPE VAULT */}
          <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-emerald-950/25 via-slate-950 to-teal-950/25 p-4 sm:p-5 space-y-3.5 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shrink-0">
                  <HardDrive className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
                    <span>Master Google Drive Storage &amp; Anti-Wipe Vault</span>
                    <span className="rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-mono px-2 py-0.5 border border-emerald-500/30">
                      LIVE ACTIVE
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Permanent master cloud drive folder where any link and all website data is preserved forever.
                  </p>
                </div>
              </div>

              {/* Master Drive Folder External Link */}
              <a
                href={masterDriveFolderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-black px-4 py-2 text-xs transition active:scale-95 shadow-md shadow-emerald-500/25 shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Master Google Drive ↗</span>
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {/* 1-Click Bring Back All Data from Google Drive */}
              <div className="rounded-xl border border-amber-500/40 bg-gradient-to-r from-amber-950/40 via-slate-900 to-black p-3.5 space-y-2 flex flex-col justify-between sm:col-span-2">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-black text-amber-300 flex items-center gap-1.5 uppercase tracking-wide">
                    <RefreshCw className={`w-4 h-4 text-amber-400 ${restoringFromDrive ? 'animate-spin' : ''}`} />
                    <span>Bring Back All Data From Google Drive Backup</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold text-amber-400 bg-amber-400/10 px-2 py-0.5 rounded border border-amber-400/30">
                    AUTOMATIC RESTORE
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  If any data is missing or removed, click below. The system will automatically restore all files, lectures, and materials from the Google Drive master backup directly into their exact position and subfolders.
                </p>
                <button
                  type="button"
                  disabled={restoringFromDrive}
                  onClick={handleRestoreFromGoogleDrive}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 py-2.5 text-xs font-black uppercase tracking-wider transition active:scale-95 cursor-pointer shadow-md shadow-amber-500/20 disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 font-black ${restoringFromDrive ? 'animate-spin' : ''}`} />
                  <span>{restoringFromDrive ? 'Restoring All Data from Drive...' : 'Bring Back All Data From Google Drive 🚀'}</span>
                </button>
              </div>

              {/* 1-Click Backup Export */}
              <div className="rounded-xl border border-white/10 bg-black/60 p-3 space-y-2 flex flex-col justify-between">
                <div>
                  <div className="text-xs font-black text-emerald-400 flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5" />
                    <span>Download 1-Click Backup (.json)</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                    Save all {studyMaterials.length} study materials and video links into a single file to keep in your Drive folder.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-emerald-500/30 text-emerald-300 hover:text-white py-2 text-xs font-black transition active:scale-95 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Backup JSON</span>
                </button>
              </div>

              {/* 1-Click Restore / Import */}
              <div className="rounded-xl border border-white/10 bg-black/60 p-3 space-y-2 flex flex-col justify-between">
                <div>
                  <div className="text-xs font-black text-cyan-400 flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Restore / Import Data from JSON</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                    Upload any previously saved backup JSON file to permanently restore all materials without losing a single item.
                  </p>
                </div>
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json"
                    onChange={handleRestoreBackupFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-cyan-500/30 text-cyan-300 hover:text-white py-2 text-xs font-black transition active:scale-95 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload &amp; Restore Backup</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Anti-Wipe Architecture Status */}
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-900/90 border border-white/5 text-[11px] text-slate-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-bold text-slate-300">Permanent Vault Protection:</span>
              <span>All user and admin materials are cached in an unbreakable permanent vault and mirrored to Cloud Firestore.</span>
            </div>
          </div>

          {/* List of Published Items */}
          <div className="rounded-2xl border border-white/10 bg-[#0a0a0a] p-4 space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-white">
              Currently Live Study Materials ({studyMaterials.length})
            </h3>

            {studyMaterials.length === 0 ? (
              <p className="text-xs text-slate-500 font-bold italic">No materials added yet.</p>
            ) : (
              <div className="space-y-2">
                {studyMaterials.map((mat, idx) => (
                  <div
                    key={mat.id}
                    style={{ animationDelay: `${Math.min(idx * 30, 300)}ms` }}
                    className="data-pop-item flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border border-white/10 bg-black/60"
                  >
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-black text-amber-400 uppercase">{mat.subjectId}</span>
                        <span className="text-slate-500">•</span>
                        <span className="text-xs font-bold text-cyan-300 uppercase">{mat.subFolderId || 'Lecture'}</span>
                        <span className="text-slate-500">•</span>
                        <span className="text-xs font-black text-white">{mat.title}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                      {(mat.driveUrl || mat.pdfUrl) && (
                        <a
                          href={mat.driveUrl || mat.pdfUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 rounded-lg bg-slate-900 border border-white/10 px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:text-white"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Drive Link</span>
                        </a>
                      )}

                      <button
                        onClick={async () => {
                          playSound('tap', soundEnabled);
                          triggerHaptic('medium', hapticsEnabled);
                          await deleteStudyMaterial(mat.id);
                          showToast(`Permanently deleted: ${mat.title}`, 'info');
                        }}
                        className="flex items-center gap-1 rounded-lg bg-rose-950/40 border border-rose-500/30 px-2.5 py-1 text-[11px] font-black text-rose-300 hover:bg-rose-900/60 transition cursor-pointer"
                        title="Permanently Delete Material"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: STUDENT KEYS */}
      {activeTab === 'keys' && (
        <div className="space-y-3.5">
          <div className="rounded-2xl border border-amber-500/30 bg-[#0a0a0a] p-4 sm:p-5 space-y-4">
            
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <h2 className="text-sm font-black text-white uppercase flex items-center gap-1.5">
                  <Key className="w-4 h-4 text-amber-400" />
                  <span>Student Access Keys</span>
                </h2>
                <p className="text-[11px] font-bold text-slate-400">
                  Click <strong>Copy Key</strong> and send to students on WhatsApp.
                </p>
              </div>

              {/* Normal vs VIP Buttons */}
              <div className="flex items-center gap-1.5 bg-black p-1 rounded-xl border border-white/10">
                <button
                  onClick={() => {
                    setKeyType('normal');
                    setKeyPage(1);
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-black transition ${
                    keyType === 'normal'
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Normal (28 Days)
                </button>
                <button
                  onClick={() => {
                    setKeyType('vip');
                    setKeyPage(1);
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-black transition ${
                    keyType === 'vip'
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  VIP (1 Year)
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowVaultKeys(!showVaultKeys)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/10 bg-black/80 hover:bg-white/10 text-slate-300 text-xs font-black transition active:scale-95 cursor-pointer shrink-0"
              >
                {showVaultKeys ? <EyeOff className="w-3.5 h-3.5 text-rose-400" /> : <Eye className="w-3.5 h-3.5 text-emerald-400" />}
                <span>{showVaultKeys ? 'Hide Codes' : 'Show Codes'}</span>
              </button>
            </div>

            {/* Keys Cards */}
            <div className="space-y-2">
              {currentVaultKeys.map((item, idx) => {
                const isRedeemed = Boolean(redeemedKeysMap[item.key]);
                const isCopied = copiedKey === item.key;
                const displayKey = showVaultKeys
                  ? item.key
                  : item.key.split('-').map((part, i) => (i === 0 ? part : '••••')).join('-');

                return (
                  <div
                    key={item.key}
                    style={{ animationDelay: `${Math.min(idx * 25, 300)}ms` }}
                    className="data-pop-item flex items-center justify-between p-3 rounded-xl border border-white/10 bg-black/60 gap-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="text-xs font-mono text-slate-500">#{(keyPage - 1) * 20 + idx + 1}</span>
                      <div>
                        <span className="font-mono text-xs sm:text-sm font-black text-white tracking-wider block">
                          {displayKey}
                        </span>
                        <span className={`text-[10px] font-black ${isRedeemed ? 'text-amber-400' : 'text-emerald-400'}`}>
                          {isRedeemed ? '● Redeemed' : '● Ready to use'}
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={() => handleCopyKey(item.key)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black transition active:scale-95 shrink-0 ${
                        isCopied
                          ? 'bg-emerald-600 text-white'
                          : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      }`}
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Key</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs font-bold">
              <button
                onClick={() => setKeyPage((p) => Math.max(1, p - 1))}
                disabled={keyPage === 1}
                className="px-3 py-1 rounded-lg border border-white/10 bg-black text-slate-300 disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-slate-400 font-mono">Page {keyPage}</span>
              <button
                onClick={() => setKeyPage((p) => p + 1)}
                className="px-3 py-1 rounded-lg border border-white/10 bg-black text-slate-300 hover:text-white"
              >
                Next
              </button>
            </div>

          </div>
        </div>
      )}

      {/* TAB 3: Video & Pop-Up Ads Manager */}
      {activeTab === 'adminStream' && (
        <div className="rounded-3xl border border-amber-500/30 bg-[#0a0a0a] p-5 sm:p-6 space-y-6">
          <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                <Tv className="w-6 h-6 animate-pulse" />
              </div>
              <div>
                <h2 className="text-base font-black text-white flex items-center gap-2">
                  <span>Video &amp; Pop-Up Ads Section Manager</span>
                  <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[9px] font-black uppercase text-slate-950 tracking-widest">
                    4-MIN AD SECTION
                  </span>
                </h2>
                <p className="text-xs text-slate-400 font-bold">
                  Configure sponsored commercial video ad stream &amp; interactive pop-up ads for the 4-minute key generation section!
                </p>
              </div>
            </div>
          </div>

          {/* Form to configure Video Ad URL and Ad Title */}
          <form onSubmit={handleSaveAdminStream} className="space-y-4">
            <div>
              <label className="text-xs font-black uppercase tracking-wider text-amber-400 block mb-1.5">
                1. Sponsored Video Stream URL (Google Drive or YouTube Link):
              </label>
              <input
                type="url"
                value={adminStreamUrlInput}
                onChange={(e) => setAdminStreamUrlInput(e.target.value)}
                placeholder="https://drive.google.com/file/d/... or https://www.youtube.com/watch?v=..."
                className="w-full rounded-2xl border border-white/20 bg-black px-4 py-3 text-xs font-mono text-white placeholder-slate-600 focus:border-amber-400 focus:outline-none"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Paste any commercial video ad URL or sponsored video stream link. If left empty, the built-in high-converting 4-minute ad stream plays automatically.
              </p>
            </div>

            <div>
              <label className="text-xs font-black uppercase tracking-wider text-amber-400 block mb-1.5">
                2. Sponsored Ad Section Headline Title:
              </label>
              <input
                type="text"
                value={adminStreamTitleInput}
                onChange={(e) => setAdminStreamTitleInput(e.target.value)}
                placeholder="Sponsored Video Ad & Reward Partner Stream"
                className="w-full rounded-2xl border border-white/20 bg-black px-4 py-3 text-xs font-bold text-white placeholder-slate-600 focus:border-amber-400 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={savingStream}
              className="w-full rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 py-3.5 text-xs font-black uppercase tracking-wider text-slate-950 transition active:scale-95 shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Tv className="w-4 h-4" />
              <span>{savingStream ? 'Saving Ad Configuration...' : 'Save Video & Pop-Up Ad Settings'}</span>
            </button>
          </form>

          {/* Pop-Up Ads Information & Status Box */}
          <div className="rounded-2xl border border-white/10 bg-black p-4 space-y-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 block">
              Pop-Up Ads in That Section
            </span>
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
              <span>
                Interactive Pop-Up Ads Active inside the 4-Minute Ad Section
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-medium leading-relaxed">
              Pop-up ads automatically display as interactive overlays over the video ad player during the 4-minute watch period. Students must stay in that section for the full 4 minutes to receive their 69-Hour Key Pass.
            </p>
          </div>
        </div>
      )}

      {/* TAB 4: Netlify & Hosting Deployment Package */}
      {activeTab === 'infinityfree' && (
        <div className="rounded-3xl border border-cyan-500/30 bg-[#0a0a0a] p-5 sm:p-6 space-y-6">
          <div className="flex items-center gap-3 border-b border-white/10 pb-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/30">
              <FolderArchive className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-black text-white flex items-center gap-2">
                <span>Netlify &amp; Web Hosting Deployment Package</span>
                <span className="rounded-full bg-cyan-500 px-2 py-0.5 text-[9px] font-black uppercase text-slate-950 tracking-widest">
                  NETLIFY READY
                </span>
              </h2>
              <p className="text-xs text-slate-400 font-bold">
                100% configured for <strong>Netlify Drop</strong>, <strong>Netlify Git</strong>, and <strong>InfinityFree</strong> with SPA routing and ads.txt
              </p>
            </div>
          </div>

          {/* NETLIFY SECTION (FEATURED) */}
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/20 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-emerald-400 animate-pulse" />
                <h3 className="text-sm font-black text-white uppercase tracking-wider">
                  Option 1: Netlify Instant Deploy (Recommended)
                </h3>
              </div>
              <span className="text-[10px] font-black uppercase bg-emerald-500/20 text-emerald-300 px-2.5 py-0.5 rounded-full border border-emerald-500/30 w-fit">
                Instant HTTPS &bull; Free Custom Domain
              </span>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed font-medium">
              We have fully prepared your project for Netlify with pre-configured <code className="text-emerald-300 font-mono font-bold">_redirects</code> (no 404 on page reload), <code className="text-emerald-300 font-mono font-bold">netlify.toml</code>, and <code className="text-emerald-300 font-mono font-bold">ads.txt</code>.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleDownloadNetlifyZip}
                disabled={isGeneratingNetlifyZip}
                className="inline-flex items-center gap-2 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-5 py-3 text-xs font-black uppercase tracking-wider transition active:scale-95 shadow-lg shadow-emerald-500/20 cursor-pointer disabled:opacity-50"
              >
                {isGeneratingNetlifyZip ? (
                  <RefreshCw className="w-4 h-4 font-black animate-spin" />
                ) : (
                  <Download className="w-4 h-4 font-black" />
                )}
                <span>{isGeneratingNetlifyZip ? 'Downloading ZIP...' : '1. Direct Download ZIP'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const url = window.location.origin + '/netlify-deploy.zip';
                  navigator.clipboard.writeText(url).then(() => {
                    setCopiedZipUrl(true);
                    playSound('tap');
                    triggerHaptic('success');
                    setTimeout(() => setCopiedZipUrl(false), 3000);
                  });
                }}
                className="inline-flex items-center gap-2 rounded-2xl bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/30 px-4 py-3 text-xs font-bold transition active:scale-95 cursor-pointer shadow-xs"
              >
                <Copy className="w-4 h-4" />
                <span>{copiedZipUrl ? 'Link Copied to Clipboard!' : '2. Copy Direct Download Link'}</span>
              </button>

              <a
                href="https://app.netlify.com/drop"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-2xl bg-white/10 hover:bg-white/20 text-white px-4 py-3 text-xs font-bold transition active:scale-95 border border-white/15"
              >
                <span>3. Open Netlify Drop ↗</span>
              </a>
            </div>

            {/* Live ZIP Generation Status Toast */}
            {netlifyZipStatusMsg && (
              <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-2 animate-fadeIn">
                <CheckCircle className="w-4 h-4 shrink-0 text-emerald-400" />
                <span>{netlifyZipStatusMsg}</span>
              </div>
            )}

            {/* Direct URL Box for Manual Browsing */}
            <div className="rounded-xl border border-white/10 bg-black/60 p-3 space-y-1 text-xs">
              <span className="text-[10px] font-black uppercase text-slate-400 block tracking-wider">
                Direct URL (Paste into any browser tab to download instantly):
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={typeof window !== 'undefined' ? `${window.location.origin}/netlify-deploy.zip` : '/netlify-deploy.zip'}
                  className="w-full bg-transparent text-[11px] font-mono text-emerald-400 outline-none select-all"
                />
              </div>
              <p className="text-[10px] text-amber-300/90 font-medium">
                💡 <strong>Why in-frame download might be blocked:</strong> If your browser blocks downloads inside this preview window, simply click <strong>&quot;2. Copy Direct Download Link&quot;</strong> and paste it in a new browser tab!
              </p>
            </div>

            {/* Quick 3-Step Netlify Drop Guide */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 text-xs font-bold">
              <div className="p-3 rounded-xl bg-black/60 border border-white/10 space-y-1">
                <span className="text-emerald-400 font-black">1. Download ZIP</span>
                <p className="text-slate-300 font-normal text-[11px]">
                  Click the green button above to download <code className="text-emerald-300 font-mono">netlify-deploy.zip</code>.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-black/60 border border-white/10 space-y-1">
                <span className="text-emerald-400 font-black">2. Drop Directly or Unzip</span>
                <p className="text-slate-300 font-normal text-[11px]">
                  You can drag <code className="text-emerald-300 font-mono">netlify-deploy.zip</code> directly onto <a href="https://app.netlify.com/drop" target="_blank" rel="noreferrer" className="text-emerald-400 underline font-bold">app.netlify.com/drop</a>! If unzipping first, drag the folder that directly contains <code className="text-white font-mono">index.html</code>.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-black/60 border border-white/10 space-y-1">
                <span className="text-emerald-400 font-black">3. Live Instantly!</span>
                <p className="text-slate-300 font-normal text-[11px]">
                  Netlify immediately gives you a live HTTPS URL and allows linking your custom root domain for Google AdSense!
                </p>
              </div>
            </div>

            {/* Netlify Git Info */}
            <div className="p-3.5 rounded-xl bg-slate-900/80 border border-white/10 text-xs space-y-1 text-slate-300">
              <div className="font-bold text-white flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                <span>Deploying via Git Repository?</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                If connecting via GitHub / GitLab on Netlify, use build command: <code className="text-emerald-300 font-mono font-bold">npm run build</code> and publish directory: <code className="text-emerald-300 font-mono font-bold">dist</code>. All settings in <code className="text-white font-mono">netlify.toml</code> will apply automatically!
              </p>
            </div>
          </div>

          {/* INFINITYFREE SECTION */}
          <div className="rounded-2xl border border-cyan-500/30 bg-cyan-950/20 p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <h3 className="text-xs font-black text-cyan-300 uppercase tracking-wider">
                Option 2: InfinityFree Web Hosting Package
              </h3>
              <span className="text-[10px] font-bold text-cyan-400">cPanel / htdocs</span>
            </div>

            <p className="text-xs text-slate-300">
              Built for Apache web servers with <code className="text-cyan-300 font-mono">.htaccess</code> for clean routing.
            </p>

            <div className="flex items-center gap-3">
              <a
                href="/infinityfree-deploy.zip"
                download="infinityfree-deploy.zip"
                className="inline-flex items-center gap-2 rounded-2xl bg-cyan-600 hover:bg-cyan-500 text-white px-5 py-2.5 text-xs font-black uppercase tracking-wider transition active:scale-95 shadow cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download infinityfree-deploy.zip</span>
              </a>
            </div>
          </div>

          {/* FULL SOURCE CODE ARCHIVE SECTION */}
          <div className="rounded-2xl border border-purple-500/30 bg-purple-950/20 p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <h3 className="text-xs font-black text-purple-300 uppercase tracking-wider">
                Option 3: Complete Project Source Code (All New Data &amp; Firebase)
              </h3>
              <span className="text-[10px] font-bold text-purple-400">Full Source ZIP</span>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Contains 100% of the raw codebase, all newly created components, Firebase auth configurations, Firestore rules, and scripts.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="/study-alpha-source.zip"
                download="study-alpha-source.zip"
                className="inline-flex items-center gap-2 rounded-2xl bg-purple-600 hover:bg-purple-500 text-white px-5 py-2.5 text-xs font-black uppercase tracking-wider transition active:scale-95 shadow cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download study-alpha-source.zip</span>
              </a>

              <a
                href="/project-source.zip"
                download="project-source.zip"
                className="inline-flex items-center gap-2 rounded-2xl bg-slate-800 hover:bg-slate-700 text-purple-300 border border-purple-500/30 px-4 py-2.5 text-xs font-bold transition active:scale-95 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Alternative Mirror (project-source.zip)</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: GOOGLE ADSENSE & MONETIZATION */}
      {activeTab === 'adsense' && (
        <div className="rounded-3xl border border-emerald-500/30 bg-[#0a0a0a] p-5 sm:p-6 space-y-6">
          <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <h2 className="text-sm sm:text-base font-black text-white uppercase flex items-center gap-2">
                <Tv className="w-5 h-5 text-emerald-400" />
                <span>Google AdSense &amp; Rewarded Ads Integration</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Configure your Google AdSense Publisher Account to monetize 4-minute ad watching sessions for key generation.
              </p>
            </div>
            <span className="rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[10px] font-black px-3 py-1 uppercase">
              Monetization
            </span>
          </div>

          <form onSubmit={handleSaveAdsense} className="space-y-4">
            {/* Publisher ID */}
            <div className="space-y-1.5">
              <label className="block text-xs font-black uppercase text-slate-300">
                1. Google AdSense Publisher ID (Client ID)
              </label>
              <input
                type="text"
                value={adsensePubId}
                onChange={(e) => setAdsensePubId(e.target.value)}
                placeholder="ca-pub-XXXXXXXXXXXXXXXX"
                className="w-full rounded-2xl border border-white/15 bg-black/80 px-4 py-3 text-xs font-mono font-bold text-emerald-300 placeholder-slate-600 focus:border-emerald-400 focus:outline-none"
              />
              <p className="text-[11px] text-slate-500">
                Found in your Google AdSense Dashboard &rarr; Account &rarr; Settings &rarr; Account Information.
              </p>
            </div>

            {/* Ad Unit Slot ID */}
            <div className="space-y-1.5">
              <label className="block text-xs font-black uppercase text-slate-300">
                2. Ad Unit Slot ID (Rewarded / Display)
              </label>
              <input
                type="text"
                value={adsenseSlotId}
                onChange={(e) => setAdsenseSlotId(e.target.value)}
                placeholder="e.g. 1234567890"
                className="w-full rounded-2xl border border-white/15 bg-black/80 px-4 py-3 text-xs font-mono font-bold text-emerald-300 placeholder-slate-600 focus:border-emerald-400 focus:outline-none"
              />
              <p className="text-[11px] text-slate-500">
                Create a Display or Rewarded Ad Unit in Google AdSense &rarr; Ads &rarr; By ad unit.
              </p>
            </div>

            {/* Enable Live AdSense Toggle */}
            <div className="flex items-center justify-between p-4 rounded-2xl border border-white/10 bg-black/60">
              <div className="space-y-0.5">
                <span className="block text-xs font-black text-white">Enable Live Google AdSense Ads</span>
                <span className="text-[11px] text-slate-400">
                  When enabled, live Google AdSense ads will load in the 4-minute sponsor reward area.
                </span>
              </div>
              <input
                type="checkbox"
                checked={adsenseEnabled}
                onChange={(e) => setAdsenseEnabled(e.target.checked)}
                className="h-5 w-5 rounded border-white/20 text-emerald-500 focus:ring-emerald-400 cursor-pointer accent-emerald-500"
              />
            </div>

            <button
              type="submit"
              disabled={savingAdsense}
              className="w-full rounded-2xl bg-emerald-500 hover:bg-emerald-400 py-3 text-xs font-black uppercase tracking-wider text-slate-950 transition active:scale-95 shadow-md flex items-center justify-center gap-2"
            >
              <span>{savingAdsense ? 'Saving Configuration...' : 'Save AdSense Settings'}</span>
              <Check className="w-4 h-4 font-black" />
            </button>
          </form>

          {/* Live ads.txt Preview & Verification Box */}
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/20 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black uppercase text-emerald-400 tracking-wider">
                📄 Generated Netlify ads.txt File Content
              </span>
              <button
                type="button"
                onClick={() => {
                  const pubId = adsensePubId.trim() || 'pub-0000000000000000';
                  const cleanPub = pubId.startsWith('ca-pub-') ? pubId.replace(/^ca-/, '') : (pubId.startsWith('pub-') ? pubId : `pub-${pubId}`);
                  const code = `google.com, ${cleanPub}, DIRECT, f08c47fec0942fa0`;
                  navigator.clipboard.writeText(code);
                  playSound('tap');
                  triggerHaptic('success');
                  setSuccessMsg('ads.txt snippet copied to clipboard!');
                  setTimeout(() => setSuccessMsg(null), 3000);
                }}
                className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold transition active:scale-95 flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy ads.txt Code</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed font-medium">
              This code is automatically included in your Netlify ZIP deployment at <code className="text-emerald-300 font-mono">/ads.txt</code> to eliminate the &ldquo;Unauthorized Sellers&rdquo; warning in Google AdSense:
            </p>
            <div className="p-3 rounded-xl bg-black/80 border border-emerald-500/30 text-emerald-400 font-mono text-xs select-all overflow-x-auto">
              google.com, {(adsensePubId.trim().startsWith('ca-pub-') ? adsensePubId.trim().replace(/^ca-/, '') : (adsensePubId.trim().startsWith('pub-') ? adsensePubId.trim() : `pub-${adsensePubId.trim() || '0000000000000000'}` ))}, DIRECT, f08c47fec0942fa0
            </div>
          </div>

          {/* Why AdSense shows "Restricted to Domain" Warning Box */}
          <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-4 space-y-2">
            <div className="flex items-center gap-2 text-amber-400 font-black text-xs uppercase tracking-wider">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>Important: Why Google AdSense Shows &ldquo;Restricted to Domain&rdquo; or Subdomain Error</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Google AdSense strictly requires a <strong>root custom domain</strong> (like <code className="text-emerald-300 font-mono font-bold">yourname.com</code> or <code className="text-emerald-300 font-mono font-bold">studyalphapro.in</code>). 
              AdSense <strong>does not permit</strong> preview subdomains like <code className="text-rose-300 font-mono">*.run.app</code> or free shared subdomains like <code className="text-rose-300 font-mono">*.infinityfreeapp.com</code>.
            </p>
            <div className="pt-1 text-[11px] text-amber-200/90 space-y-1">
              <div>• <strong>Solution:</strong> Purchase or link a custom domain (e.g., from Namecheap, GoDaddy, Hostinger for ~$1-$3).</div>
              <div>• <strong>Format to enter in AdSense:</strong> Enter strictly <code className="text-white font-mono bg-black/60 px-1 py-0.5 rounded">yourname.com</code> (without <code className="text-slate-400 font-mono">https://</code> or trailing slashes).</div>
            </div>
          </div>

          {/* Guide on How to Connect AdSense */}
          <div className="space-y-3 pt-4 border-t border-white/10">
            <h3 className="text-xs font-black text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
              <DollarSign className="w-4 h-4" />
              How to Connect Your App to Google AdSense (Step-by-Step Guide):
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-bold">
              <div className="rounded-2xl border border-white/10 bg-black/60 p-4 space-y-1.5">
                <span className="text-emerald-400 font-black">Step 1: Sign Up for Google AdSense</span>
                <p className="text-slate-300 font-normal leading-relaxed">
                  Go to <a href="https://www.google.com/adsense/start/" target="_blank" rel="noreferrer" className="text-emerald-400 underline font-bold">adsense.google.com</a> and sign in with your Google account.
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-black/60 p-4 space-y-1.5">
                <span className="text-emerald-400 font-black">Step 2: Add Your Custom Root Domain</span>
                <p className="text-slate-300 font-normal leading-relaxed">
                  Click <strong>Sites &rarr; Add Site</strong>. Enter your custom domain (e.g., <code className="text-emerald-300 font-mono">studyalpha.com</code>). Do not enter subdomains or URLs starting with <code className="text-slate-400 font-mono">https://</code>.
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-black/60 p-4 space-y-1.5">
                <span className="text-emerald-400 font-black">Step 3: Copy Your Publisher ID</span>
                <p className="text-slate-300 font-normal leading-relaxed">
                  Copy your <code className="text-emerald-300 font-mono">ca-pub-XXXXXXXXXXXX</code> and paste it in the box above. The app will automatically embed your verification tag into the page header.
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-black/60 p-4 space-y-1.5">
                <span className="text-emerald-400 font-black">Step 4: Request Review</span>
                <p className="text-slate-300 font-normal leading-relaxed">
                  In Google AdSense, click <strong>&quot;Request Review&quot;</strong>. Once approved (typically 1-3 days), live ads and earnings will appear automatically!
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
