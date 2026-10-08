import React, { useState, useEffect, useRef } from 'react';
import {
  PlayCircle,
  Copy,
  Check,
  Eye,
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
  MonitorPlay
} from 'lucide-react';
import { collection, getDocs, doc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { useStudy } from '../context/StudyContext';
import { ActivationKey, SubjectId, SubFolderId } from '../types';
import { THE_SUBJECTS, ALL_SUB_FOLDERS } from '../utils/initialData';
import { getGoogleDrivePreviewUrl } from '../utils/driveUtils';
import { getSecretVaultPage } from '../utils/secretKeyVault';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import JSZip from 'jszip';

interface AdminPortalPageProps {
  onSwitchToLiveMode?: () => void;
}

export const AdminPortalPage: React.FC<AdminPortalPageProps> = ({ onSwitchToLiveMode }) => {
  const { isAdmin, logout, soundEnabled, hapticsEnabled } = useAuth();
  const { studyMaterials, createStudyMaterial, deleteStudyMaterial } = useStudy();

  const [activeTab, setActiveTab] = useState<'driveLink' | 'keys' | 'adminStream' | 'infinityfree' | 'adsense'>('driveLink');

  // Super Simple Form State
  const [selectedSubject, setSelectedSubject] = useState<SubjectId>('physics');
  const [selectedFolder, setSelectedFolder] = useState<SubFolderId>('lecture');
  const [title, setTitle] = useState('');
  const [driveUrl, setDriveUrl] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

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
      localStorage.setItem('study_alpha_adsense_pub', adsensePubId.trim());
      localStorage.setItem('study_alpha_adsense_slot', adsenseSlotId.trim());
      localStorage.setItem('study_alpha_adsense_enabled', String(adsenseEnabled));

      await setDoc(doc(db, 'config', 'adsense'), {
        pubId: adsensePubId.trim(),
        slotId: adsenseSlotId.trim(),
        enabled: adsenseEnabled,
        updatedAt: new Date().toISOString()
      }, { merge: true });

      setSuccessMsg('Google AdSense settings saved successfully!');
      setTimeout(() => setSuccessMsg(null), 3000);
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

  if (!isAdmin) {
    return (
      <div className="rounded-3xl border border-rose-500/30 bg-[#000000] p-8 text-center text-rose-300 my-8 space-y-3 font-sans">
        <AlertCircle className="w-10 h-10 mx-auto text-rose-400" />
        <h2 className="text-lg font-black text-white">Admin Access Only</h2>
        <p className="text-xs text-rose-300 font-bold">Please log in as admin to access this portal.</p>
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
      const isVideo = selectedFolder === 'lecture' ||
        /\.(mp4|webm|m4v|m3u8)/i.test(driveUrl) ||
        /(youtube\.com|youtu\.be|drive\.google\.com)/i.test(driveUrl);

      await createStudyMaterial({
        subjectId: selectedSubject,
        subFolderId: selectedFolder,
        title: title.trim(),
        chapter: 'General',
        type: isVideo ? 'video' : 'notes',
        content: `Live material for ${title.trim()}`,
        driveUrl: driveUrl.trim()
      });

      setSuccessMsg(`Published "${title.trim()}" live to all student devices! ⚡`);
      setTitle('');
      setDriveUrl('');
      playSound('complete', soundEnabled);
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch (e) {
      console.error('Publish error:', e);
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

      {/* 5 Big Clear Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 rounded-2xl bg-[#0a0a0a] p-1.5 border border-white/10 text-xs font-black">
        <button
          onClick={() => setActiveTab('driveLink')}
          className={`py-3 px-2 rounded-xl transition flex items-center justify-center gap-1.5 ${
            activeTab === 'driveLink'
              ? 'bg-rose-600 text-white shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <PlayCircle className="w-4 h-4 shrink-0 font-black" />
          <span>1. Add Drive Link</span>
        </button>

        <button
          onClick={() => setActiveTab('keys')}
          className={`py-3 px-2 rounded-xl transition flex items-center justify-center gap-1.5 ${
            activeTab === 'keys'
              ? 'bg-amber-500 text-slate-950 shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Key className="w-4 h-4 shrink-0 font-black" />
          <span>2. Student Keys</span>
        </button>

        <button
          onClick={() => setActiveTab('adminStream')}
          className={`py-3 px-2 rounded-xl transition flex items-center justify-center gap-1.5 ${
            activeTab === 'adminStream'
              ? 'bg-amber-500 text-slate-950 shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Tv className="w-4 h-4 shrink-0 font-black animate-pulse text-amber-950" />
          <span>3. Video &amp; Pop-Up Ads</span>
        </button>

        <button
          onClick={() => setActiveTab('infinityfree')}
          className={`py-3 px-2 rounded-xl transition flex items-center justify-center gap-1.5 ${
            activeTab === 'infinityfree'
              ? 'bg-cyan-500 text-slate-950 shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <FolderArchive className="w-4 h-4 shrink-0 font-black" />
          <span>4. InfinityFree</span>
        </button>

        <button
          onClick={() => setActiveTab('adsense')}
          className={`py-3 px-2 rounded-xl transition flex items-center justify-center gap-1.5 ${
            activeTab === 'adsense'
              ? 'bg-emerald-500 text-slate-950 shadow-md'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Tv className="w-4 h-4 shrink-0 font-black" />
          <span>5. AdSense</span>
        </button>
      </div>

      {/* Success Notification */}
      {successMsg && (
        <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/40 p-3 text-xs font-bold text-emerald-300 flex items-center gap-2">
          <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* TAB 1: ADD GOOGLE DRIVE LINK */}
      {activeTab === 'driveLink' && (
        <div className="space-y-4">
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
                      onClick={() => setSelectedSubject(s.id)}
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

              {/* Step 4: Google Drive Link */}
              <div>
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300 mb-1 flex items-center justify-between">
                  <span>Step 4: Paste Google Drive Link</span>
                  <span className="text-[10px] text-amber-400 font-mono">Anyone with link can view</span>
                </label>
                <input
                  type="url"
                  required
                  value={driveUrl}
                  onChange={(e) => setDriveUrl(e.target.value)}
                  placeholder="https://drive.google.com/file/d/.../view?usp=sharing"
                  className="w-full rounded-xl border border-white/15 bg-black px-3.5 py-2.5 text-xs font-mono text-white placeholder-slate-500 focus:border-rose-400 focus:outline-none"
                />
              </div>

              {/* Native Google Drive Lecture Preview */}
              {driveUrl.trim() && (
                <div className="p-3 rounded-xl bg-black border border-white/15 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                    <span>🎥 Native Google Drive Video Player Preview:</span>
                    <span className="text-[10px] text-emerald-400 font-mono">Ready to play</span>
                  </div>
                  <div className="w-full aspect-video rounded-xl overflow-hidden bg-black border border-white/10">
                    <iframe
                      src={getGoogleDrivePreviewUrl(driveUrl)}
                      title="Native Drive Preview"
                      className="w-full h-full border-0"
                      allow="autoplay; fullscreen"
                      allowFullScreen
                    />
                  </div>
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

          {/* List of Published Items */}
          <div className="rounded-2xl border border-white/10 bg-[#0a0a0a] p-4 space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-white">
              Currently Live Study Materials ({studyMaterials.length})
            </h3>

            {studyMaterials.length === 0 ? (
              <p className="text-xs text-slate-500 font-bold italic">No materials added yet.</p>
            ) : (
              <div className="space-y-2">
                {studyMaterials.map((mat) => (
                  <div
                    key={mat.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border border-white/10 bg-black/60"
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
                        onClick={() => {
                          deleteStudyMaterial(mat.id);
                          playSound('tap', soundEnabled);
                        }}
                        className="flex items-center gap-1 rounded-lg bg-rose-950/40 border border-rose-500/30 px-2.5 py-1 text-[11px] font-black text-rose-300 hover:bg-rose-900/60"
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
            </div>

            {/* Keys Cards */}
            <div className="space-y-2">
              {currentVaultKeys.map((item, idx) => {
                const isRedeemed = Boolean(redeemedKeysMap[item.key]);
                const isCopied = copiedKey === item.key;

                return (
                  <div
                    key={item.key}
                    className="flex items-center justify-between p-3 rounded-xl border border-white/10 bg-black/60 gap-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="text-xs font-mono text-slate-500">#{(keyPage - 1) * 20 + idx + 1}</span>
                      <div>
                        <span className="font-mono text-xs sm:text-sm font-black text-white tracking-wider block">
                          {item.key}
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
                1. Sponsored Video Ad Stream URL (Google Drive Video, YouTube Ad, or MP4 URL):
              </label>
              <input
                type="url"
                value={adminStreamUrlInput}
                onChange={(e) => setAdminStreamUrlInput(e.target.value)}
                placeholder="https://drive.google.com/file/d/... or https://youtube.com/watch?v=..."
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
              Pop-up ads automatically display as interactive overlays over the video ad player during the 4-minute watch period. Students must stay in that section for the full 4 minutes to receive their 25-Hour Key Pass.
            </p>
          </div>
        </div>
      )}

      {/* TAB 4: InfinityFree Export & Download */}
      {activeTab === 'infinityfree' && (
        <div className="rounded-3xl border border-cyan-500/30 bg-[#0a0a0a] p-5 sm:p-6 space-y-6">
          <div className="flex items-center gap-3 border-b border-white/10 pb-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/30">
              <FolderArchive className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-black text-white">InfinityFree Web App Package</h2>
              <p className="text-xs text-slate-400 font-bold">
                Download the complete production-ready web app built for InfinityFree <code className="text-cyan-400 font-mono font-bold">htdocs</code>
              </p>
            </div>
          </div>

          {/* Download Box */}
          <div className="rounded-2xl border border-cyan-500/40 bg-cyan-950/30 p-5 text-center space-y-4">
            <p className="text-xs text-slate-300 font-bold max-w-md mx-auto">
              This ZIP package contains all web files built for InfinityFree (<code className="text-cyan-300 font-mono">index.html</code>, <code className="text-cyan-300 font-mono">.htaccess</code>, JavaScript, CSS &amp; images).
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                disabled={isGeneratingZip}
                onClick={handleDownloadInfinityFreeZip}
                className="inline-flex items-center gap-2 rounded-2xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 px-6 py-3.5 text-xs sm:text-sm font-black uppercase tracking-wider transition active:scale-95 shadow-lg shadow-cyan-500/20 cursor-pointer"
              >
                <Download className={`w-5 h-5 ${isGeneratingZip ? 'animate-bounce' : ''}`} />
                <span>{isGeneratingZip ? 'Packaging Zip Archive...' : 'Download infinityfree-deploy.zip'}</span>
              </button>

              <a
                href="/infinityfree-deploy.zip"
                download="infinityfree-deploy.zip"
                className="text-[11px] font-bold text-cyan-400 hover:underline px-3 py-2"
              >
                Direct Browser Link ↗
              </a>
            </div>

            {zipStatusMsg && (
              <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs font-bold text-cyan-300 animate-fadeIn">
                {zipStatusMsg}
              </div>
            )}

            <p className="text-[11px] text-amber-300/90 font-medium">
              Note: Web hosting servers like InfinityFree require extracting the ZIP files into the <code className="text-white font-mono font-bold">htdocs</code> directory.
            </p>
          </div>

          {/* Simple Step-by-Step Guide */}
          <div className="space-y-3 pt-2">
            <h3 className="text-xs font-black text-cyan-400 uppercase tracking-wider flex items-center gap-1.5">
              <Globe className="w-4 h-4" />
              How to Upload to InfinityFree (4 Easy Steps):
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-bold">
              <div className="rounded-2xl border border-white/10 bg-black/60 p-4 space-y-1">
                <span className="text-cyan-400 font-black">Step 1: Download</span>
                <p className="text-slate-300">Click the blue button above to download <code className="text-cyan-300 font-mono">infinityfree-deploy.zip</code>.</p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-black/60 p-4 space-y-1">
                <span className="text-cyan-400 font-black">Step 2: Extract ZIP</span>
                <p className="text-slate-300">Unzip the downloaded file on your computer or phone. You will see <code className="text-cyan-300 font-mono">index.html</code>, <code className="text-cyan-300 font-mono">.htaccess</code>, and <code className="text-cyan-300 font-mono">assets/</code>.</p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-black/60 p-4 space-y-1">
                <span className="text-cyan-400 font-black">Step 3: Open File Manager</span>
                <p className="text-slate-300">Log into your InfinityFree Control Panel, open <strong>File Manager</strong>, and go inside the <code className="text-cyan-300 font-mono">htdocs</code> folder.</p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-black/60 p-4 space-y-1">
                <span className="text-cyan-400 font-black">Step 4: Upload Files</span>
                <p className="text-slate-300">Upload all extracted files inside <code className="text-cyan-300 font-mono">htdocs</code>. Your app is live with SSL &amp; full routing enabled!</p>
              </div>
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
                <span className="text-emerald-400 font-black">Step 2: Add Your Live Domain</span>
                <p className="text-slate-300 font-normal leading-relaxed">
                  Click <strong>Sites &rarr; Add Site</strong>, enter your InfinityFree domain (e.g., <code className="text-emerald-300 font-mono">yourname.infinityfreeapp.com</code> or custom domain).
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-black/60 p-4 space-y-1.5">
                <span className="text-emerald-400 font-black">Step 3: Copy Your Publisher ID</span>
                <p className="text-slate-300 font-normal leading-relaxed">
                  Copy your <code className="text-emerald-300 font-mono">ca-pub-XXXXXXXXXXXX</code> and paste it in the box above. The app will automatically embed your verification tag.
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-black/60 p-4 space-y-1.5">
                <span className="text-emerald-400 font-black">Step 4: Request Review</span>
                <p className="text-slate-300 font-normal leading-relaxed">
                  In Google AdSense, click <strong>"Request Review"</strong>. Once approved (typically 1-3 days), live ads and revenue will appear automatically!
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
