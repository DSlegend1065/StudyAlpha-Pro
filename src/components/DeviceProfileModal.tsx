import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Check, Loader2, Lock, Mail, Trash2, User, X, Calendar } from 'lucide-react';
import { useModalScrollLock } from '../utils/useModalScrollLock';
import { AdminImageCropperModal } from './AdminImageCropperModal';
import {
  getCachedDeviceProfile,
  fetchDeviceProfileFromCloud,
  saveDeviceProfile
} from '../services/deviceProfileService';
import { detectDeviceMetadata, getPublicDeviceName } from '../utils/deviceKeyVerification';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { useStudy } from '../context/StudyContext';

interface DeviceProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const DeviceProfileModal: React.FC<DeviceProfileModalProps> = ({ isOpen, onClose }) => {
  useModalScrollLock(isOpen);
  const { uiMode, soundEnabled, hapticsEnabled, showToast } = useStudy();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [displayName, setDisplayName] = useState<string>('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [gmail, setGmail] = useState<string>('');
  const [age, setAge] = useState<string>('');
  const [lockedUiLabel, setLockedUiLabel] = useState<string>('');
  const [realDeviceLabel, setRealDeviceLabel] = useState<string>(() => getPublicDeviceName());
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Cropper state
  const [rawCropSrc, setRawCropSrc] = useState<string>('');
  const [isCropperOpen, setIsCropperOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    const cached = getCachedDeviceProfile();
    const fallbackName = getPublicDeviceName();
    setDisplayName(cached?.displayName || fallbackName);
    setPhotoDataUrl(cached?.photoDataUrl || null);
    setGmail(cached?.gmail || '');
    setAge(typeof cached?.age === 'number' ? String(cached.age) : '');
    setRealDeviceLabel(cached?.realDeviceName || fallbackName);
    const activeChoice =
      cached?.uiLocked && (cached.uiChoice === 'old' || cached.uiChoice === 'varom')
        ? cached.uiChoice
        : uiMode;
    setLockedUiLabel(activeChoice === 'old' ? 'Griffin OS · Permanent' : 'Clean UI · Permanent');

    // Also pull latest saved profile from Firestore (if online)
    fetchDeviceProfileFromCloud()
      .then((cloud) => {
        if (!active || !cloud) return;
        setDisplayName(cloud.displayName || fallbackName);
        setPhotoDataUrl(cloud.photoDataUrl || null);
        setGmail(cloud.gmail || '');
        setAge(typeof cloud.age === 'number' ? String(cloud.age) : '');
        setRealDeviceLabel(cloud.realDeviceName || fallbackName);
        if (cloud.uiLocked && (cloud.uiChoice === 'old' || cloud.uiChoice === 'varom')) {
          setLockedUiLabel(
            cloud.uiChoice === 'old' ? 'Griffin OS · Permanent' : 'Clean UI · Permanent'
          );
        }
      })
      .catch(() => {});

    detectDeviceMetadata()
      .then((meta) => {
        if (!active || !meta?.publicDeviceName) return;
        setRealDeviceLabel(meta.deviceName || meta.publicDeviceName);
        setDisplayName((prev) => (prev.trim() ? prev : meta.publicDeviceName));
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [isOpen, uiMode]);

  useEffect(() => {
    if (!isOpen || isCropperOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isCropperOpen, isSaving, onClose]);

  const handlePickFile = () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    fileInputRef.current?.click();
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select an image file.', 'error');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      showToast('Image is too large. Please choose a smaller photo.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        setRawCropSrc(reader.result);
        setIsCropperOpen(true);
      }
    };
    reader.onerror = () => {
      showToast('Could not read the selected image.', 'error');
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      showToast('Please enter a name for your device.', 'error');
      return;
    }

    const trimmedGmail = gmail.trim();
    if (trimmedGmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedGmail)) {
      showToast('Please enter a valid Gmail address or leave it empty.', 'error');
      return;
    }

    let parsedAge: number | null = null;
    const trimmedAge = age.trim();
    if (trimmedAge) {
      const n = Number(trimmedAge);
      if (!Number.isInteger(n) || n < 1 || n > 120) {
        showToast('Please enter an age between 1 and 120 or leave it empty.', 'error');
        return;
      }
      parsedAge = n;
    }

    setIsSaving(true);
    playSound('click', soundEnabled);
    try {
      await saveDeviceProfile({
        displayName: trimmedName,
        photoDataUrl,
        gmail: trimmedGmail || undefined,
        age: parsedAge
      });
      playSound('success', soundEnabled);
      triggerHaptic('success', hapticsEnabled);
      showToast('Profile saved permanently', 'success');
      onClose();
    } catch {
      showToast('Could not save profile right now.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  const isOldUi = uiMode === 'old';

  return createPortal(
    <>
      <div
        data-modal="true"
        data-modal-root="true"
        onClick={(e) => {
          if (e.target === e.currentTarget && !isSaving && !isCropperOpen) onClose();
        }}
        className="fixed inset-0 z-[2147483640] flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 overflow-y-auto overscroll-contain"
      >
        <form
          data-modal-card="true"
          onSubmit={handleSave}
          className={`relative w-full max-w-sm rounded-[28px] border shadow-2xl overflow-hidden flex flex-col ${
            isOldUi
              ? 'bg-[#0F172A] border-slate-700/80 text-white'
              : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          {/* Header */}
          <div
            className={`px-5 pt-4 pb-3 flex items-center justify-between border-b ${
              isOldUi ? 'border-white/10' : 'border-slate-100'
            }`}
          >
            <h2 className="text-sm font-bold tracking-tight">Dev. Option</h2>
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              aria-label="Close"
              className={`no-liquid w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                isOldUi
                  ? 'bg-white/10 hover:bg-white/20 text-slate-200'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="px-6 py-6 space-y-5">
            {/* Big Centered Circular DP Picker */}
            <div className="flex flex-col items-center gap-2.5">
              <div className="relative">
                <button
                  type="button"
                  onClick={handlePickFile}
                  aria-label="Select profile picture from gallery"
                  className={`no-liquid group relative w-28 h-28 rounded-full overflow-hidden border-2 flex items-center justify-center cursor-pointer transition-transform active:scale-95 shadow-lg ${
                    isOldUi
                      ? 'bg-slate-800 border-sky-400/50 hover:border-sky-400'
                      : 'bg-slate-100 border-slate-300 hover:border-sky-500'
                  }`}
                >
                  {photoDataUrl ? (
                    <img
                      src={photoDataUrl}
                      alt="Profile picture preview"
                      className="w-full h-full object-cover object-center"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-1">
                      <Camera
                        className={`w-8 h-8 ${isOldUi ? 'text-slate-300' : 'text-slate-400'}`}
                      />
                      <span
                        className={`text-[11px] font-semibold ${
                          isOldUi ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        Add DP
                      </span>
                    </div>
                  )}
                  <span className="absolute inset-0 bg-black/0 group-hover:bg-black/35 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <Camera className="w-6 h-6 text-white" />
                  </span>
                </button>

                {photoDataUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      playSound('click', soundEnabled);
                      setPhotoDataUrl(null);
                    }}
                    aria-label="Remove profile picture"
                    title="Remove photo"
                    className="no-liquid absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-rose-600 hover:bg-rose-500 text-white border-2 border-white dark:border-slate-900 flex items-center justify-center shadow-md cursor-pointer transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileSelected}
                className="hidden"
              />
            </div>

            {/* Name Field (Pre-filled with custom or real device name) */}
            <div className="space-y-1.5">
              <label
                htmlFor="sapro-dev-name"
                className={`block text-xs font-semibold ${
                  isOldUi ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                Name
              </label>
              <div className="relative">
                <User
                  className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                    isOldUi ? 'text-slate-400' : 'text-slate-400'
                  }`}
                />
                <input
                  id="sapro-dev-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={60}
                  placeholder={realDeviceLabel}
                  className={`w-full h-11 pl-10 pr-3.5 rounded-2xl border text-sm font-medium outline-none transition ${
                    isOldUi
                      ? 'bg-slate-900/90 border-slate-700 focus:border-sky-400 text-white placeholder:text-slate-500'
                      : 'bg-slate-50 border-slate-200 focus:border-sky-500 text-slate-900 placeholder:text-slate-400'
                  }`}
                />
              </div>
            </div>

            {/* Optional Private Gmail */}
            <div className="space-y-1.5">
              <label
                htmlFor="sapro-dev-gmail"
                className={`block text-xs font-semibold ${
                  isOldUi ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                Gmail <span className="font-normal opacity-65">(optional)</span>
              </label>
              <div className="relative">
                <Mail
                  className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                    isOldUi ? 'text-slate-400' : 'text-slate-400'
                  }`}
                />
                <input
                  id="sapro-dev-gmail"
                  type="email"
                  value={gmail}
                  onChange={(e) => setGmail(e.target.value)}
                  maxLength={254}
                  placeholder="Gmail (optional)"
                  className={`w-full h-11 pl-10 pr-3.5 rounded-2xl border text-sm font-medium outline-none transition ${
                    isOldUi
                      ? 'bg-slate-900/90 border-slate-700 focus:border-sky-400 text-white placeholder:text-slate-500'
                      : 'bg-slate-50 border-slate-200 focus:border-sky-500 text-slate-900 placeholder:text-slate-400'
                  }`}
                />
              </div>
            </div>

            {/* Optional Private Age */}
            <div className="space-y-1.5">
              <label
                htmlFor="sapro-dev-age"
                className={`block text-xs font-semibold ${
                  isOldUi ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                Age <span className="font-normal opacity-65">(optional)</span>
              </label>
              <div className="relative">
                <Calendar
                  className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                    isOldUi ? 'text-slate-400' : 'text-slate-400'
                  }`}
                />
                <input
                  id="sapro-dev-age"
                  type="number"
                  min={1}
                  max={120}
                  inputMode="numeric"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="Age (optional)"
                  className={`w-full h-11 pl-10 pr-3.5 rounded-2xl border text-sm font-medium outline-none transition ${
                    isOldUi
                      ? 'bg-slate-900/90 border-slate-700 focus:border-sky-400 text-white placeholder:text-slate-500'
                      : 'bg-slate-50 border-slate-200 focus:border-sky-500 text-slate-900 placeholder:text-slate-400'
                  }`}
                />
              </div>
            </div>

            {/* Read-only permanent UI lock notice */}
            <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
              <span
                className={`inline-flex items-center gap-1 font-medium ${
                  isOldUi ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                <Lock className="w-3 h-3" />
                <span>{lockedUiLabel}</span>
              </span>
              <span className={isOldUi ? 'text-slate-500' : 'text-slate-400'}>
                Gmail &amp; age stay private
              </span>
            </div>

            {/* Done Button */}
            <button
              type="submit"
              disabled={isSaving}
              className="no-liquid w-full h-11 rounded-2xl bg-sky-600 hover:bg-sky-500 active:scale-[0.98] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition disabled:opacity-60 shadow-md"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              <span>{isSaving ? 'Saving...' : 'Done'}</span>
            </button>
          </div>
        </form>
      </div>

      <AdminImageCropperModal
        isOpen={isCropperOpen}
        imageSrc={rawCropSrc}
        title="Crop Profile Picture"
        defaultAspect="1:1"
        onCancel={() => {
          setIsCropperOpen(false);
          setRawCropSrc('');
        }}
        onApply={(croppedDataUrl) => {
          setPhotoDataUrl(croppedDataUrl);
          setIsCropperOpen(false);
          setRawCropSrc('');
          playSound('success', soundEnabled);
        }}
      />
    </>,
    document.body
  );
};
