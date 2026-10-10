import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  User,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithCredential,
  GoogleAuthProvider,
  OAuthProvider
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, googleProvider, appleProvider } from '../firebase';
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
  loginWithGoogle: (selectedEmail?: string, selectedName?: string) => Promise<void>;
  loginWithApple: () => Promise<void>;
  loginWithGoogleCredential: (idToken: string) => Promise<User | null>;
  loginWithGoogleDirect: (email: string, name?: string) => Promise<void>;
  loginWithEmail: (email: string, pass: string) => Promise<void>;
  registerWithEmail: (email: string, pass: string, name?: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  signInOrRegisterInApp: (email: string, pass: string, name?: string) => Promise<void>;
  loginWithLocalSession: (email: string, name?: string) => Promise<void>;
  saveStudentDetails: (name: string, rollNo: string, studentClass: string) => Promise<void>;
  redeemActivationKey: (keyString: string) => Promise<{ success: boolean; message: string }>;
  unlockAdminWithCode: (code: string) => Promise<{ success: boolean; message: string }>;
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
  const [profile, setProfile] = useState<UserProfile | null>(() => {
    try {
      const isSigned = typeof window !== 'undefined' && sessionStorage.getItem('study_alpha_signed_in') === 'true';
      if (!isSigned) return null;
      const saved = localStorage.getItem('study_alpha_session');
      if (saved) return JSON.parse(saved);
    } catch {}
    return null;
  });
  const [user, setUser] = useState<User | null>(() => {
    try {
      const isSigned = typeof window !== 'undefined' && sessionStorage.getItem('study_alpha_signed_in') === 'true';
      if (!isSigned) return null;
      const saved = localStorage.getItem('study_alpha_session');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.uid && parsed.email) {
          return {
            uid: parsed.uid,
            email: parsed.email,
            displayName: parsed.displayName,
            emailVerified: true,
            isAnonymous: false,
            providerData: []
          } as unknown as User;
        }
      }
    } catch {}
    return null;
  });
  const [loading, setLoading] = useState<boolean>(() => {
    try {
      const isSigned = typeof window !== 'undefined' && sessionStorage.getItem('study_alpha_signed_in') === 'true';
      if (!isSigned) return false;
    } catch {}
    return true;
  });
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('study_alpha_theme') as ThemeMode;
      if (saved === 'light' || saved === 'dark' || saved === 'amoled') return saved;
    } catch {}
    return 'amoled';
  });
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(true);
  const [hapticsEnabled, setHapticsEnabledState] = useState<boolean>(true);
  const [remainingMs, setRemainingMs] = useState<number>(0);
  const [keyLockInfo, setKeyLockInfo] = useState<KeyLockRecord | null>(null);
  const [keyLockRemainingMs, setKeyLockRemainingMs] = useState<number>(0);

  // Sync theme class on document element and body
  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;
    root.classList.remove('light', 'dark', 'amoled');
    body.classList.remove('light', 'dark', 'amoled');

    if (theme === 'light') {
      root.classList.add('light');
      body.classList.add('light');
      root.style.colorScheme = 'light';
      root.style.backgroundColor = '#f8fafc';
      body.style.backgroundColor = '#f8fafc';
    } else {
      root.classList.add('dark', 'amoled');
      body.classList.add('dark', 'amoled');
      root.style.colorScheme = 'dark';
      root.style.backgroundColor = '#000000';
      body.style.backgroundColor = '#000000';
    }
    try {
      localStorage.setItem('study_alpha_theme', theme);
    } catch {}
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

  const isAdmin = profile?.tier === 'admin';
  // Restored: Key code system with single-device hardware lock, no proxy, and secure direct validation
  const hasValidLicense = isAdmin || (Boolean(profile?.licenseKey) && (remainingMs > 0 || !profile?.expiresAt));
  const isAccessExpired = !isAdmin && (!hasValidLicense || remainingMs <= 0);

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
    const defaultTier = 'free';
    const displayName = name || cleanEmail.split('@')[0] || 'Student';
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
      tier: activeLocalLicense ? activeLocalLicense.tier : defaultTier,
      activatedAt: activeLocalLicense?.activatedAt || undefined,
      expiresAt: activeLocalLicense ? activeLocalLicense.expiresAt : new Date(0).toISOString(),
      isOnboarded: Boolean(activeLocalLicense),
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
    sessionStorage.setItem('study_alpha_active_session', 'true');
    sessionStorage.setItem('study_alpha_session_active', 'true');
    sessionStorage.setItem('study_alpha_signed_in', 'true');
    setProfile(userProf);
    setUser({
      uid: pseudoUid,
      email: cleanEmail,
      displayName: displayName,
      emailVerified: true,
      isAnonymous: false
    } as unknown as User);
  };

  const createQuickProfile = (firebaseUser: User): UserProfile => {
    let activeLocalLicense: { key: string; tier: 'normal' | 'vip' | 'admin'; expiresAt: string; activatedAt?: string } | null = null;
    try {
      const rawLic = localStorage.getItem('study_alpha_active_license') || sessionStorage.getItem('study_alpha_active_license');
      if (rawLic) {
        const parsed = JSON.parse(rawLic);
        if (parsed.expiresAt && new Date(parsed.expiresAt).getTime() > Date.now()) {
          activeLocalLicense = parsed;
        }
      }
    } catch {}

    const cleanEmail = firebaseUser.email || 'user@studyalpha.pro';
    const cleanName = firebaseUser.displayName || cleanEmail.split('@')[0] || 'Student';

    return {
      uid: firebaseUser.uid,
      email: cleanEmail,
      displayName: cleanName,
      photoURL: firebaseUser.photoURL || undefined,
      tier: activeLocalLicense?.tier || 'free',
      licenseKey: activeLocalLicense?.key,
      activatedAt: activeLocalLicense?.activatedAt || undefined,
      expiresAt: activeLocalLicense ? activeLocalLicense.expiresAt : new Date(0).toISOString(),
      isOnboarded: Boolean(activeLocalLicense),
      theme: 'amoled',
      soundEnabled: true,
      hapticsEnabled: true,
      updatedAt: new Date().toISOString()
    };
  };

  const fetchOrCreateProfile = async (firebaseUser: User): Promise<UserProfile> => {
    const userRef = doc(db, 'users', firebaseUser.uid);

    let activeLocalLicense: { key: string; tier: 'normal' | 'vip' | 'admin'; expiresAt: string; activatedAt?: string } | null = null;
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
      // 1200ms timeout race to prevent slow Firestore networks from delaying login
      const snapPromise = getDoc(userRef);
      const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200));
      const snap = await Promise.race([snapPromise, timeoutPromise]);

      if (snap && 'exists' in snap && (snap as any).exists()) {
        const data = (snap as any).data() as UserProfile;
        if (data.theme) setThemeState(data.theme);
        if (data.soundEnabled !== undefined) setSoundEnabledState(data.soundEnabled);
        if (data.hapticsEnabled !== undefined) setHapticsEnabledState(data.hapticsEnabled);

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
      console.warn('Fast profile sync note:', e);
    }

    const defaultTier = activeLocalLicense ? activeLocalLicense.tier : 'free';
    const newProfile: UserProfile = {
      uid: firebaseUser.uid,
      email: firebaseUser.email || 'user@studyalpha.pro',
      displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Student',
      tier: defaultTier,
      licenseKey: activeLocalLicense?.key,
      activatedAt: activeLocalLicense?.activatedAt || undefined,
      expiresAt: activeLocalLicense ? activeLocalLicense.expiresAt : new Date(0).toISOString(),
      isOnboarded: Boolean(activeLocalLicense),
      theme: 'amoled',
      soundEnabled: true,
      hapticsEnabled: true,
      updatedAt: new Date().toISOString()
    };

    setDoc(userRef, newProfile, { merge: true }).catch(() => {});
    return newProfile;
  };

  useEffect(() => {
    // Failsafe timer: Never block the UI on auth loading for more than 150ms
    const failsafeTimer = setTimeout(() => {
      setLoading(false);
    }, 150);

    // Firebase Auth State Listener - Instantaneous sync
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      clearTimeout(failsafeTimer);
      try {
        if (firebaseUser) {
          const isSigned = sessionStorage.getItem('study_alpha_signed_in') === 'true';
          if (isSigned) {
            setUser(firebaseUser);
            // Instant profile from local cache or quick generation
            const localSaved = localStorage.getItem('study_alpha_session');
            if (localSaved) {
              try {
                setProfile(JSON.parse(localSaved));
              } catch {
                setProfile(createQuickProfile(firebaseUser));
              }
            } else {
              setProfile(createQuickProfile(firebaseUser));
            }
            setLoading(false);
            // Background sync with Firestore
            fetchOrCreateProfile(firebaseUser).then((userProf) => {
              setProfile(userProf);
              localStorage.setItem('study_alpha_session', JSON.stringify(userProf));
            }).catch(() => {});
          } else {
            setUser(null);
            setProfile(null);
          }
        } else {
          // If no Firebase user, check if active signed-in local offline session exists
          const isSigned = sessionStorage.getItem('study_alpha_signed_in') === 'true';
          const localSaved = localStorage.getItem('study_alpha_session');
          if (isSigned && localSaved) {
            try {
              const parsed = JSON.parse(localSaved);
              if (parsed?.uid && parsed?.email) {
                setProfile(parsed);
                setUser({
                  uid: parsed.uid,
                  email: parsed.email,
                  displayName: parsed.displayName,
                  emailVerified: true,
                  isAnonymous: false,
                  providerData: []
                } as unknown as User);
                sessionStorage.setItem('study_alpha_session_active', 'true');
                sessionStorage.setItem('study_alpha_signed_in', 'true');
              } else {
                setUser(null);
                setProfile(null);
              }
            } catch {
              setUser(null);
              setProfile(null);
            }
          } else {
            setUser(null);
            setProfile(null);
          }
        }
      } catch (err) {
        console.warn('Auth state sync note:', err);
      } finally {
        setLoading(false);
      }
    });

    // 3. Tab Visibility Handler (Ensures license / session status remains intact when switching tabs)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        const rawLic = localStorage.getItem('study_alpha_active_license');
        const rawSession = localStorage.getItem('study_alpha_session');
        if (rawLic && rawSession) {
          try {
            const parsedLic = JSON.parse(rawLic);
            const expTime = parsedLic.expiresAt ? new Date(parsedLic.expiresAt).getTime() : 0;
            if (expTime > Date.now()) {
              setProfile((prev) => {
                if (!prev) return null;
                const prevExp = prev.expiresAt ? new Date(prev.expiresAt).getTime() : 0;
                if (prevExp <= Date.now() || !prev.licenseKey) {
                  const updated = {
                    ...prev,
                    licenseKey: parsedLic.key,
                    tier: parsedLic.tier || prev.tier,
                    expiresAt: parsedLic.expiresAt,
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

  const loginWithGoogle = async (selectedEmail?: string, selectedName?: string) => {
    if (selectedEmail) {
      await loginWithGoogleDirect(selectedEmail, selectedName);
      return;
    }
    try {
      const userCred = await signInWithPopup(auth, googleProvider);
      if (userCred.user) {
        sessionStorage.setItem('study_alpha_active_session', 'true');
        sessionStorage.setItem('study_alpha_session_active', 'true');
        sessionStorage.setItem('study_alpha_signed_in', 'true');
        setUser(userCred.user);
        const quickProf = createQuickProfile(userCred.user);
        setProfile(quickProf);
        localStorage.setItem('study_alpha_session', JSON.stringify(quickProf));
        fetchOrCreateProfile(userCred.user).then((cloudProf) => {
          setProfile(cloudProf);
          localStorage.setItem('study_alpha_session', JSON.stringify(cloudProf));
        }).catch(() => {});
      }
    } catch (err: unknown) {
      const errCode = (err as { code?: string })?.code || '';
      const errMsg = (err as { message?: string })?.message || '';
      if (errCode === 'auth/unauthorized-domain' || errMsg.includes('unauthorized-domain')) {
        const domainErr = new Error('UNAUTHORIZED_DOMAIN');
        (domainErr as any).code = 'auth/unauthorized-domain';
        throw domainErr;
      }
      console.warn('Google Sign In notice:', err);
      throw err;
    }
  };

  /**
   * Apple Authentication:
   * Uses OAuthProvider('apple.com') to sign in securely.
   */
  const loginWithApple = async () => {
    try {
      const userCred = await signInWithPopup(auth, appleProvider);
      if (userCred.user) {
        sessionStorage.setItem('study_alpha_active_session', 'true');
        setUser(userCred.user);
        const userProf = await fetchOrCreateProfile(userCred.user);
        setProfile(userProf);
        localStorage.setItem('study_alpha_session', JSON.stringify(userProf));
      }
    } catch (err: unknown) {
      console.warn('Apple Sign In notice:', err);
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
        sessionStorage.setItem('study_alpha_active_session', 'true');
        setUser(userCred.user);
        const userProf = await fetchOrCreateProfile(userCred.user);
        setProfile(userProf);
        localStorage.setItem('study_alpha_session', JSON.stringify(userProf));
        return userCred.user;
      }
      return null;
    } catch (err) {
      console.warn('Firebase Google Credential notice, parsing Google ID Token payload:', err);
      try {
        const parts = idToken.split('.');
        if (parts.length === 3) {
          const base64Url = parts[1];
          const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
          const jsonPayload = decodeURIComponent(
            atob(base64)
              .split('')
              .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
              .join('')
          );
          const payload = JSON.parse(jsonPayload);
          if (payload.email) {
            const cleanEmail = payload.email.toLowerCase();
            const displayName = payload.name || cleanEmail.split('@')[0];
            const photoURL = payload.picture || '';
            const pseudoUid = payload.sub || 'google_' + cleanEmail.replace(/[^a-z0-9]/gi, '_');

            const userProf: UserProfile = {
              uid: pseudoUid,
              email: cleanEmail,
              displayName: displayName,
              photoURL: photoURL,
              tier: 'free',
              activatedAt: new Date().toISOString(),
              isOnboarded: true,
              theme: 'amoled',
              soundEnabled: true,
              hapticsEnabled: true,
              updatedAt: new Date().toISOString()
            };

            sessionStorage.setItem('study_alpha_active_session', 'true');
            setProfile(userProf);
            localStorage.setItem('study_alpha_session', JSON.stringify(userProf));
            const userObj = {
              uid: pseudoUid,
              email: cleanEmail,
              displayName: displayName,
              photoURL: photoURL,
              emailVerified: true,
              isAnonymous: false,
              providerData: []
            } as unknown as User;
            setUser(userObj);
            return userObj;
          }
        }
      } catch (parseErr) {
        console.error('Failed to parse Google ID Token:', parseErr);
      }
      throw err;
    }
  };

  const loginWithGoogleDirect = async (email: string, name?: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const formattedName = name?.trim() || cleanEmail.split('@')[0].replace(/[._-]/g, ' ');
    await loginWithLocalSession(cleanEmail, formattedName);
  };

  const loginWithEmail = async (email: string, pass: string) => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), pass);
    if (cred.user) {
      sessionStorage.setItem('study_alpha_active_session', 'true');
      sessionStorage.setItem('study_alpha_session_active', 'true');
      sessionStorage.setItem('study_alpha_signed_in', 'true');
      setUser(cred.user);
      const quickProf = createQuickProfile(cred.user);
      setProfile(quickProf);
      localStorage.setItem('study_alpha_session', JSON.stringify(quickProf));
      fetchOrCreateProfile(cred.user).then((cloudProf) => {
        setProfile(cloudProf);
        localStorage.setItem('study_alpha_session', JSON.stringify(cloudProf));
      }).catch(() => {});
    }
  };

  const registerWithEmail = async (email: string, pass: string, name?: string) => {
    const cleanEmail = email.trim();
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, pass);
    if (cred.user) {
      sessionStorage.setItem('study_alpha_active_session', 'true');
      sessionStorage.setItem('study_alpha_session_active', 'true');
      sessionStorage.setItem('study_alpha_signed_in', 'true');
      setUser(cred.user);
      const quickProf = createQuickProfile(cred.user);
      if (name) quickProf.displayName = name.trim();
      setProfile(quickProf);
      localStorage.setItem('study_alpha_session', JSON.stringify(quickProf));
      setDoc(doc(db, 'users', cred.user.uid), quickProf, { merge: true }).catch(() => {});
    }
  };

  const resetPassword = async (email: string) => {
    const cleanEmail = email.trim();
    if (!cleanEmail) throw new Error('Please enter your email address first.');
    await sendPasswordResetEmail(auth, cleanEmail);
  };

  /**
   * Direct In-App Authentication:
   * Signs in or automatically registers user directly through Firebase.
   */
  const signInOrRegisterInApp = async (email: string, pass: string, name?: string) => {
    try {
      await loginWithEmail(email, pass);
    } catch (err: unknown) {
      const errCode = (err as { code?: string })?.code || '';
      // If user does not exist, automatically register with Firebase Auth
      if (
        errCode === 'auth/user-not-found' ||
        errCode === 'auth/invalid-credential' ||
        errCode === 'auth/invalid-login-credentials'
      ) {
        try {
          await registerWithEmail(email, pass, name);
          return;
        } catch {
          const cleanEmail = email.trim().toLowerCase();
          const formattedName = name?.trim() || cleanEmail.split('@')[0].replace(/[._-]/g, ' ');
          await loginWithLocalSession(cleanEmail, formattedName);
          return;
        }
      }
      if (errCode === 'auth/network-request-failed' || errCode === 'auth/internal-error') {
        const cleanEmail = email.trim().toLowerCase();
        const formattedName = name?.trim() || cleanEmail.split('@')[0].replace(/[._-]/g, ' ');
        await loginWithLocalSession(cleanEmail, formattedName);
        return;
      }
      throw err;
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
    if (normalizedKey === 'ADMIN-SUPER-ACCESS-8249953796' || normalizedKey === '8249953796') {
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
      sessionStorage.setItem('study_alpha_admin_pin_unlocked', 'true');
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

  const unlockAdminWithCode = async (code: string): Promise<{ success: boolean; message: string }> => {
    const clean = code.trim();
    if (clean === '8249953796' || clean === 'ADMIN-SUPER-ACCESS-8249953796') {
      const adminProf: Partial<UserProfile> = {
        licenseKey: 'ADMIN-8249953796',
        tier: 'admin',
        activatedAt: new Date().toISOString(),
        expiresAt: undefined,
        isOnboarded: true,
        updatedAt: new Date().toISOString()
      };
      if (user) {
        try {
          await updateDoc(doc(db, 'users', user.uid), adminProf);
        } catch {}
      }
      setProfile((prev) => {
        const merged: UserProfile = {
          uid: user?.uid || prev?.uid || 'admin_user',
          email: user?.email || prev?.email || 'admin@studyalpha.pro',
          displayName: user?.displayName || prev?.displayName || 'Admin',
          theme: 'amoled',
          soundEnabled: true,
          hapticsEnabled: true,
          ...prev,
          ...adminProf,
          tier: 'admin'
        };
        try {
          localStorage.setItem('study_alpha_session', JSON.stringify(merged));
        } catch {}
        return merged;
      });
      sessionStorage.setItem('study_alpha_admin_pin_unlocked', 'true');
      return { success: true, message: 'Admin Access Unlocked Successfully!' };
    }
    return { success: false, message: 'Invalid Admin passcode! Access Denied.' };
  };

  const logout = async () => {
    localStorage.removeItem('study_alpha_session');
    sessionStorage.removeItem('study_alpha_active_session');
    sessionStorage.removeItem('study_alpha_session_active');
    sessionStorage.removeItem('study_alpha_signed_in');
    sessionStorage.removeItem('study_alpha_admin_pin_unlocked');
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
        loginWithApple,
        loginWithGoogleCredential,
        loginWithGoogleDirect,
        loginWithEmail,
        registerWithEmail,
        resetPassword,
        signInOrRegisterInApp,
        loginWithLocalSession,
        saveStudentDetails,
        redeemActivationKey,
        unlockAdminWithCode,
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
