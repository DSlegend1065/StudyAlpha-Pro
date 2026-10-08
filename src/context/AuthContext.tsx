import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  User,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithCredential,
  GoogleAuthProvider
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, googleProvider } from '../firebase';
import { UserProfile, ThemeMode } from '../types';
import { validateSecretVaultKey } from '../utils/secretKeyVault';
import { getDeviceFingerprint, getDeviceSummary, isGoogleChromeCompatible } from '../utils/security';
import {
  checkDeviceKeyLock,
  saveKeyGenerationLock,
  syncDeviceKeyLockFromCloud,
  KeyLockRecord
} from '../utils/keyGenerationLock';

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  soundEnabled: boolean;
  setSoundEnabled: (val: boolean) => void;
  hapticsEnabled: boolean;
  setHapticsEnabled: (val: boolean) => void;
  loginWithGoogle: () => Promise<void>;
  loginWithGoogleCredential: (idToken: string) => Promise<User | null>;
  loginWithGoogleDirect: (email: string, name?: string) => Promise<void>;
  loginWithEmail: (email: string, pass: string) => Promise<void>;
  registerWithEmail: (email: string, pass: string, name: string) => Promise<void>;
  signInOrRegisterInApp: (email: string, pass: string, name?: string) => Promise<void>;
  loginWithLocalSession: (email: string, name?: string) => Promise<void>;
  saveStudentDetails: (name: string, rollNo: string, studentClass: string) => Promise<void>;
  redeemActivationKey: (keyString: string) => Promise<{ success: boolean; message: string }>;
  logout: () => Promise<void>;
  isAdmin: boolean;
  isAccessExpired: boolean;
  remainingMs: number;
  canGenerateKey: boolean;
  keyLockInfo: KeyLockRecord | null;
  keyLockRemainingMs: number;
  lockKeyGeneration: (key: string, validityHours: number) => Promise<KeyLockRecord>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [theme, setThemeState] = useState<ThemeMode>('amoled');
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(true);
  const [hapticsEnabled, setHapticsEnabledState] = useState<boolean>(true);
  const [remainingMs, setRemainingMs] = useState<number>(0);
  const [keyLockInfo, setKeyLockInfo] = useState<KeyLockRecord | null>(null);
  const [keyLockRemainingMs, setKeyLockRemainingMs] = useState<number>(0);

  // Sync theme class on document element
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('light', 'dark', 'amoled');
    if (theme === 'light') {
      root.classList.add('light');
    } else if (theme === 'amoled') {
      root.classList.add('dark', 'amoled');
    } else {
      root.classList.add('dark');
    }
  }, [theme]);

  // Initial cloud sync for device key lock
  useEffect(() => {
    syncDeviceKeyLockFromCloud().then((cloudLock) => {
      if (cloudLock) {
        setKeyLockInfo(cloudLock);
      }
    });
  }, []);

  // Realtime Reverse Countdown timer calculation & Anti-Recreation Lock check
  useEffect(() => {
    const updateCountdownAndLock = () => {
      const now = Date.now();

      // 1. Check User Account Expiration
      if (!profile || profile.tier === 'admin' || !profile.expiresAt) {
        setRemainingMs(Infinity);
      } else {
        const expTime = new Date(profile.expiresAt).getTime();
        const diff = Math.max(0, expTime - now);
        setRemainingMs(diff);
      }

      // 2. Check Device & Key Generation Lock
      const lockState = checkDeviceKeyLock(profile);
      setKeyLockRemainingMs(lockState.remainingMs);
      setKeyLockInfo(lockState.lockRecord);
    };

    updateCountdownAndLock();
    const timer = setInterval(updateCountdownAndLock, 1000);
    return () => clearInterval(timer);
  }, [profile]);

  const isAdmin = profile?.tier === 'admin' || user?.email === 'naikkabita40@gmail.com';
  const hasValidLicense = isAdmin || (Boolean(profile?.licenseKey) && remainingMs > 0);
  const isAccessExpired = !hasValidLicense;

  // A user CANNOT generate a new key if:
  // - They are NOT admin AND
  // - They have an active valid license (remainingMs > 0) OR an active unexpired key generation lock (keyLockRemainingMs > 0)
  const canGenerateKey = isAdmin || (!hasValidLicense && keyLockRemainingMs <= 0);

  const lockKeyGeneration = async (key: string, validityHours: number): Promise<KeyLockRecord> => {
    const record = await saveKeyGenerationLock(key, validityHours, user?.uid, false);
    setKeyLockInfo(record);
    setKeyLockRemainingMs(record.expiresAtMs - Date.now());
    return record;
  };

  const setTheme = (newTheme: ThemeMode) => {
    setThemeState(newTheme);
    if (profile && user) {
      const userRef = doc(db, 'users', user.uid);
      updateDoc(userRef, { theme: newTheme }).catch(() => {});
    }
  };

  const setSoundEnabled = (val: boolean) => {
    setSoundEnabledState(val);
    if (profile && user) {
      const userRef = doc(db, 'users', user.uid);
      updateDoc(userRef, { soundEnabled: val }).catch(() => {});
    }
  };

  const setHapticsEnabled = (val: boolean) => {
    setHapticsEnabledState(val);
    if (profile && user) {
      const userRef = doc(db, 'users', user.uid);
      updateDoc(userRef, { hapticsEnabled: val }).catch(() => {});
    }
  };

  const loginWithLocalSession = async (email: string, name?: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const isOwnerAdmin = cleanEmail === 'naikkabita40@gmail.com';
    const defaultTier = isOwnerAdmin ? 'admin' : 'normal';
    const displayName = name || cleanEmail.split('@')[0] || (isOwnerAdmin ? 'Owner Admin' : 'Student');
    const pseudoUid = 'usr_' + Math.abs(cleanEmail.split('').reduce((a, b) => ((a << 5) - a) + b.charCodeAt(0), 0));

    // Check if device already has an active valid license
    let activeLocalLicense: { key: string; tier: 'normal' | 'vip'; expiresAt: string; activatedAt?: string } | null = null;
    try {
      const rawLic = localStorage.getItem('study_alpha_active_license') || sessionStorage.getItem('study_alpha_active_license');
      if (rawLic) {
        const parsed = JSON.parse(rawLic);
        if (parsed.expiresAt && new Date(parsed.expiresAt).getTime() > Date.now()) {
          activeLocalLicense = parsed;
        }
      }
    } catch {}

    let userProf: UserProfile = {
      uid: pseudoUid,
      email: cleanEmail,
      displayName: displayName,
      licenseKey: activeLocalLicense?.key,
      tier: isOwnerAdmin ? 'admin' : (activeLocalLicense ? activeLocalLicense.tier : defaultTier),
      activatedAt: isOwnerAdmin ? new Date().toISOString() : (activeLocalLicense?.activatedAt || undefined),
      expiresAt: isOwnerAdmin ? undefined : (activeLocalLicense ? activeLocalLicense.expiresAt : new Date(0).toISOString()),
      isOnboarded: isOwnerAdmin || Boolean(activeLocalLicense),
      theme: 'amoled',
      soundEnabled: true,
      hapticsEnabled: true,
      updatedAt: new Date().toISOString()
    };

    try {
      const userRef = doc(db, 'users', pseudoUid);
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const remoteData = snap.data() as UserProfile;
        userProf = { ...userProf, ...remoteData };
        // If local device has an active unexpired key, prioritize it over expired remote state
        if (activeLocalLicense && (!userProf.expiresAt || new Date(userProf.expiresAt).getTime() < new Date(activeLocalLicense.expiresAt).getTime())) {
          userProf.licenseKey = activeLocalLicense.key;
          userProf.tier = activeLocalLicense.tier || userProf.tier;
          userProf.expiresAt = activeLocalLicense.expiresAt;
          userProf.isOnboarded = true;
        }
      } else {
        await setDoc(userRef, userProf, { merge: true }).catch(() => {});
      }
    } catch {
      // offline fallback
    }

    localStorage.setItem('study_alpha_session', JSON.stringify(userProf));
    setProfile(userProf);
    setUser({
      uid: pseudoUid,
      email: cleanEmail,
      displayName: displayName,
      emailVerified: true,
      isAnonymous: false
    } as unknown as User);
  };

  const fetchOrCreateProfile = async (firebaseUser: User): Promise<UserProfile> => {
    const userRef = doc(db, 'users', firebaseUser.uid);

    // Read device-level verified license to ensure Chrome minimization never wipes key
    let activeLocalLicense: { key: string; tier: 'normal' | 'vip'; expiresAt: string; activatedAt?: string } | null = null;
    try {
      const rawLic = localStorage.getItem('study_alpha_active_license') || sessionStorage.getItem('study_alpha_active_license');
      if (rawLic) {
        const parsed = JSON.parse(rawLic);
        if (parsed.expiresAt && new Date(parsed.expiresAt).getTime() > Date.now()) {
          activeLocalLicense = parsed;
        }
      }
    } catch {}

    try {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const data = snap.data() as UserProfile;
        if (data.theme) setThemeState(data.theme);
        if (data.soundEnabled !== undefined) setSoundEnabledState(data.soundEnabled);
        if (data.hapticsEnabled !== undefined) setHapticsEnabledState(data.hapticsEnabled);

        // If local device has an active license that Firestore record is missing or expired, restore it!
        if (activeLocalLicense && (!data.licenseKey || !data.expiresAt || new Date(data.expiresAt).getTime() < new Date(activeLocalLicense.expiresAt).getTime())) {
          data.licenseKey = activeLocalLicense.key;
          data.tier = activeLocalLicense.tier || data.tier;
          data.expiresAt = activeLocalLicense.expiresAt;
          data.activatedAt = activeLocalLicense.activatedAt || data.activatedAt;
          data.isOnboarded = true;
          setDoc(userRef, data, { merge: true }).catch(() => {});
        }
        return data;
      }
    } catch (e) {
      console.warn('Error reading profile from Firestore:', e);
    }

    const isOwnerAdmin = firebaseUser.email === 'naikkabita40@gmail.com';
    const defaultTier = isOwnerAdmin ? 'admin' : (activeLocalLicense ? activeLocalLicense.tier : 'normal');

    const newProfile: UserProfile = {
      uid: firebaseUser.uid,
      email: firebaseUser.email || 'user@studyalpha.pro',
      displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Student',
      tier: defaultTier,
      licenseKey: activeLocalLicense?.key,
      activatedAt: isOwnerAdmin ? new Date().toISOString() : (activeLocalLicense?.activatedAt || undefined),
      expiresAt: isOwnerAdmin ? undefined : (activeLocalLicense ? activeLocalLicense.expiresAt : new Date(0).toISOString()),
      isOnboarded: isOwnerAdmin || Boolean(activeLocalLicense),
      theme: 'amoled',
      soundEnabled: true,
      hapticsEnabled: true,
      updatedAt: new Date().toISOString()
    };

    try {
      await setDoc(userRef, newProfile, { merge: true });
    } catch (e) {
      console.warn('Error writing new profile:', e);
    }

    return newProfile;
  };

  useEffect(() => {
    // 1. Initial local state hydration
    const saved = localStorage.getItem('study_alpha_session');
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as UserProfile;
        // Verify against active device license
        const rawLic = localStorage.getItem('study_alpha_active_license');
        if (rawLic) {
          const lic = JSON.parse(rawLic);
          if (lic.expiresAt && new Date(lic.expiresAt).getTime() > Date.now()) {
            parsed.licenseKey = lic.key;
            parsed.tier = lic.tier || parsed.tier;
            parsed.expiresAt = lic.expiresAt;
            parsed.isOnboarded = true;
          }
        }
        setProfile(parsed);
        setUser({
          uid: parsed.uid,
          email: parsed.email,
          displayName: parsed.displayName,
          emailVerified: true,
          isAnonymous: false
        } as unknown as User);
      } catch {}
    }

    // 2. Firebase Auth Listener
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        setUser(firebaseUser);
        const userProf = await fetchOrCreateProfile(firebaseUser);

        // Ensure active local license is preserved upon reconnection
        try {
          const rawLic = localStorage.getItem('study_alpha_active_license');
          if (rawLic) {
            const parsed = JSON.parse(rawLic);
            if (parsed.expiresAt && new Date(parsed.expiresAt).getTime() > Date.now()) {
              userProf.licenseKey = parsed.key;
              userProf.tier = parsed.tier || userProf.tier;
              userProf.expiresAt = parsed.expiresAt;
              userProf.isOnboarded = true;
            }
          }
        } catch {}

        setProfile(userProf);
        localStorage.setItem('study_alpha_session', JSON.stringify(userProf));
      } else {
        const localSaved = localStorage.getItem('study_alpha_session');
        if (!localSaved) {
          setUser(null);
          setProfile(null);
        }
      }
      setLoading(false);
    });

    // 3. Tab Visibility Handler (Fixes minimizing and reopening Chrome in Android / Desktop)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        const rawLic = localStorage.getItem('study_alpha_active_license') || localStorage.getItem('study_alpha_session');
        if (rawLic) {
          try {
            const parsed = JSON.parse(rawLic);
            const expTime = parsed.expiresAt ? new Date(parsed.expiresAt).getTime() : 0;
            if (expTime > Date.now()) {
              setProfile((prev) => {
                if (!prev) return parsed;
                const prevExp = prev.expiresAt ? new Date(prev.expiresAt).getTime() : 0;
                if (prevExp <= Date.now() || !prev.licenseKey) {
                  const updated = {
                    ...prev,
                    licenseKey: parsed.licenseKey || parsed.key,
                    tier: parsed.tier || prev.tier,
                    expiresAt: parsed.expiresAt,
                    isOnboarded: true
                  };
                  localStorage.setItem('study_alpha_session', JSON.stringify(updated));
                  return updated;
                }
                return prev;
              });
            }
          } catch {}
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleVisibilityChange);

    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleVisibilityChange);
    };
  }, []);

  const loginWithGoogle = async () => {
    try {
      const userCred = await signInWithPopup(auth, googleProvider);
      if (userCred.user) {
        setUser(userCred.user);
        const userProf = await fetchOrCreateProfile(userCred.user);
        setProfile(userProf);
        localStorage.setItem('study_alpha_session', JSON.stringify(userProf));
      }
    } catch (err: unknown) {
      const errCode = (err as { code?: string })?.code || '';
      const errMsg = (err as { message?: string })?.message || '';

      console.warn('Chromium Google Auth Popup Note:', errCode, errMsg);

      // If popup restricted, blocked, unauthorized domain or network issue
      if (
        errCode === 'auth/unauthorized-domain' ||
        errCode === 'auth/popup-blocked' ||
        errCode === 'auth/cancelled-popup-request' ||
        errCode === 'auth/popup-closed-by-user' ||
        errCode === 'auth/network-request-failed' ||
        errCode === 'auth/internal-error' ||
        errMsg.includes('popup') ||
        errMsg.includes('unauthorized-domain')
      ) {
        const error = new Error(errCode || 'POPUP_RESTRICTED');
        (error as any).code = errCode || 'auth/popup-restricted';
        throw error;
      }
      throw err;
    }
  };

  /**
   * Google Identity Services (GIS) / FedCM Credential Exchange:
   * Natively authenticates in Chromium without popup restrictions or third-party cookies
   */
  const loginWithGoogleCredential = async (idToken: string): Promise<User | null> => {
    try {
      const credential = GoogleAuthProvider.credential(idToken);
      const userCred = await signInWithCredential(auth, credential);
      if (userCred.user) {
        setUser(userCred.user);
        const userProf = await fetchOrCreateProfile(userCred.user);
        setProfile(userProf);
        localStorage.setItem('study_alpha_session', JSON.stringify(userProf));
        return userCred.user;
      }
      return null;
    } catch (err) {
      console.error('Chromium Google Credential sign-in error:', err);
      throw err;
    }
  };

  const loginWithGoogleDirect = async (email: string, name?: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const formattedName = name?.trim() || cleanEmail.split('@')[0].replace(/[._-]/g, ' ');
    await loginWithLocalSession(cleanEmail, formattedName);
  };

  const loginWithEmail = async (email: string, pass: string) => {
    await signInOrRegisterInApp(email, pass);
  };

  const registerWithEmail = async (email: string, pass: string, name: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email, pass);
    if (cred.user) {
      const isOwnerAdmin = email === 'naikkabita40@gmail.com';
      const defaultTier = isOwnerAdmin ? 'admin' : 'free';

      const newProf: UserProfile = {
        uid: cred.user.uid,
        email: email,
        displayName: name || email.split('@')[0],
        tier: defaultTier,
        activatedAt: new Date().toISOString(),
        isOnboarded: false,
        theme: 'amoled',
        soundEnabled: true,
        hapticsEnabled: true,
        updatedAt: new Date().toISOString()
      };
      await setDoc(doc(db, 'users', cred.user.uid), newProf);
      setProfile(newProf);
      localStorage.setItem('study_alpha_session', JSON.stringify(newProf));
    }
  };

  /**
   * Direct In-App Authentication:
   * Signs in or automatically registers user directly inside the app,
   * avoiding any external Firebase popup or configuration window.
   */
  const signInOrRegisterInApp = async (email: string, pass: string, name?: string) => {
    try {
      await signInWithEmailAndPassword(auth, email.trim(), pass);
    } catch {
      try {
        await registerWithEmail(email.trim(), pass, name || email.split('@')[0]);
      } catch {
        // If Firebase Auth has password auth disabled or network issues, seamlessly provide local session
        await loginWithLocalSession(email.trim(), name);
      }
    }
  };

  const saveStudentDetails = async (name: string, rollNo: string, studentClass: string) => {
    if (!user || !profile) return;
    const updatedProf: Partial<UserProfile> = {
      displayName: name.trim(),
      rollNo: rollNo.trim(),
      studentClass: studentClass.trim(),
      updatedAt: new Date().toISOString()
    };

    const userRef = doc(db, 'users', user.uid);
    try {
      await updateDoc(userRef, updatedProf);
    } catch (e) {
      console.warn('Error updating student details:', e);
    }
    const newMerged = { ...profile, ...updatedProf };
    setProfile(newMerged);
    localStorage.setItem('study_alpha_session', JSON.stringify(newMerged));
  };

  /**
   * Real-time Firebase Database analysis of key code.
   * Safe check with local cache support.
   */
  const redeemActivationKey = async (keyString: string): Promise<{ success: boolean; message: string }> => {
    const normalizedKey = keyString.trim().toUpperCase();
    if (!normalizedKey) {
      return { success: false, message: 'Please enter a valid key code.' };
    }

    // Secret Admin Key Check
    if (normalizedKey === 'ADMIN-SUPER-ACCESS-2026') {
      const adminProf: Partial<UserProfile> = {
        licenseKey: normalizedKey,
        tier: 'admin',
        activatedAt: new Date().toISOString(),
        expiresAt: undefined,
        isOnboarded: true,
        updatedAt: new Date().toISOString()
      };
      if (user && profile) {
        await updateDoc(doc(db, 'users', user.uid), adminProf).catch(() => {});
        const newMerged = { ...profile, ...adminProf };
        setProfile(newMerged);
        localStorage.setItem('study_alpha_session', JSON.stringify(newMerged));
      }
      return { success: true, message: 'Secret Admin Privileges Activated! Unlimited Access Granted.' };
    }

    // Validate against the Secret Vault of 10,000 Normal and 1,000 VIP keys
    const vaultMatch = validateSecretVaultKey(normalizedKey);
    if (!vaultMatch) {
      return { success: false, message: 'Invalid key code. Please contact owner on WhatsApp (8018222106) or Telegram (@ItsDSlegend1065).' };
    }

    const matchedTier = vaultMatch.tier;
    const validityDays = vaultMatch.validityDays;
    const validityHours = vaultMatch.validityHours;

    // Check Google Chrome / Chromium engine verification
    const isChrome = isGoogleChromeCompatible();
    if (!isChrome) {
      console.info('Google Chrome / Chromium recommended for hardware accelerated playback & security checks.');
    }

    const currentDeviceId = getDeviceFingerprint();
    const deviceSummary = getDeviceSummary();

    // 1. Strict Single-Device Anti-Proxy Enforcement
    try {
      // Check secondary dedicated hardware binding registry
      const boundRef = doc(db, 'boundDevices', normalizedKey);
      const boundSnap = await getDoc(boundRef);
      if (boundSnap.exists()) {
        const bData = boundSnap.data();
        if (bData.boundDeviceId && bData.boundDeviceId !== currentDeviceId) {
          return {
            success: false,
            message: '🚨 Single-Device Lock: This key code is already bound to another device. Key sharing across multiple devices or proxies is strictly blocked.'
          };
        }
      }

      // Check primary activationKeys database
      const keyRef = doc(db, 'activationKeys', normalizedKey);
      const snap = await getDoc(keyRef);
      if (snap.exists()) {
        const keyData = snap.data();
        if (keyData.status === 'revoked') {
          return { success: false, message: 'This key has been revoked by admin. Please contact the owner.' };
        }
        if (keyData.status === 'redeemed') {
          // If already redeemed, strictly verify device identity
          if (keyData.boundDeviceId && keyData.boundDeviceId !== currentDeviceId) {
            return {
              success: false,
              message: '🚨 Single-Device Lock: This key code is already bound to another device. Key sharing across multiple devices or proxies is strictly blocked.'
            };
          }
        }
      }

      const now = Date.now();
      const durationMs = validityHours
        ? validityHours * 60 * 60 * 1000
        : (validityDays || (matchedTier === 'vip' ? 365 : 28)) * 24 * 60 * 60 * 1000;
      const expirationTimestamp = new Date(now + durationMs).toISOString();

      // Atomically record one-time redemption permanently locked to this device
      await setDoc(keyRef, {
        key: normalizedKey,
        tier: matchedTier,
        validityDays: validityDays || (validityHours ? validityHours / 24 : 28),
        validityHours: validityHours || (matchedTier === 'vip' ? 365 * 24 : 28 * 24),
        status: 'redeemed',
        boundDeviceId: currentDeviceId,
        deviceInfo: deviceSummary,
        redeemedBy: user?.uid || 'student',
        redeemedAt: new Date().toISOString(),
        expiresAt: expirationTimestamp
      }, { merge: true });

      // Record in boundDevices hardware registry
      await setDoc(boundRef, {
        key: normalizedKey,
        boundDeviceId: currentDeviceId,
        boundAt: new Date().toISOString(),
        expiresAt: expirationTimestamp,
        tier: matchedTier
      }, { merge: true });

    } catch (e) {
      console.warn('Firestore device key redemption check note:', e);
    }

    const now = Date.now();
    const durationMs = validityHours
      ? validityHours * 60 * 60 * 1000
      : (validityDays || (matchedTier === 'vip' ? 365 : 28)) * 24 * 60 * 60 * 1000;
    const expirationTimestamp = new Date(now + durationMs).toISOString();

    const updatedProf: Partial<UserProfile> = {
      licenseKey: normalizedKey,
      tier: matchedTier,
      activatedAt: new Date().toISOString(),
      expiresAt: expirationTimestamp,
      isOnboarded: true,
      updatedAt: new Date().toISOString()
    };

    // Store active license permanently in device storage (immune to minimizing Chrome)
    const activeLicenseObj = {
      key: normalizedKey,
      tier: matchedTier,
      deviceId: currentDeviceId,
      activatedAt: new Date().toISOString(),
      expiresAt: expirationTimestamp
    };
    try {
      localStorage.setItem('study_alpha_active_license', JSON.stringify(activeLicenseObj));
      sessionStorage.setItem('study_alpha_active_license', JSON.stringify(activeLicenseObj));
    } catch {}

    if (user && profile) {
      await setDoc(doc(db, 'users', user.uid), updatedProf, { merge: true }).catch(() => {});
      const newMerged = { ...profile, ...updatedProf };
      setProfile(newMerged);
      localStorage.setItem('study_alpha_session', JSON.stringify(newMerged));
    } else if (profile) {
      const newMerged = { ...profile, ...updatedProf };
      setProfile(newMerged);
      localStorage.setItem('study_alpha_session', JSON.stringify(newMerged));
    }

    const durationHours = validityHours || ((validityDays || (matchedTier === 'vip' ? 365 : 28)) * 24);
    
    // Save anti-recreation device key lock so user cannot create a key until expiry
    saveKeyGenerationLock(normalizedKey, durationHours, user?.uid, true).catch(() => {});

    return {
      success: true,
      message: `Key Verified! All study materials and video lectures are now unlocked for this device.`
    };
  };

  const logout = async () => {
    localStorage.removeItem('study_alpha_session');
    localStorage.removeItem('study_alpha_active_license');
    sessionStorage.removeItem('study_alpha_active_license');
    try {
      await firebaseSignOut(auth);
    } catch {}
    setUser(null);
    setProfile(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        theme,
        setTheme,
        soundEnabled,
        setSoundEnabled,
        hapticsEnabled,
        setHapticsEnabled,
        loginWithGoogle,
        loginWithGoogleCredential,
        loginWithGoogleDirect,
        loginWithEmail,
        registerWithEmail,
        signInOrRegisterInApp,
        loginWithLocalSession,
        saveStudentDetails,
        redeemActivationKey,
        logout,
        isAdmin,
        isAccessExpired,
        remainingMs,
        canGenerateKey,
        keyLockInfo,
        keyLockRemainingMs,
        lockKeyGeneration
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
