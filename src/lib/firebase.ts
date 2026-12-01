import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      { experimentalForceLongPolling: true },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (retryError) {
        if (retryError instanceof Error && retryError.message.includes('the client is offline')) {
          console.error('Please check your Firebase configuration.');
        }
      }
    }
  }
}
void testConnection();

export interface FirestoreUserProfile {
  uid: string;
  name: string;
  email: string;
  engineeringTitle: string;
  organization: string;
  plan: 'Starter' | 'Pro' | 'Enterprise';
  stackTags: string[];
}

export interface FirestorePreferences {
  uid: string;
  keymap: 'vscode' | 'vim' | 'emacs';
  diffMode: 'split' | 'unified';
  consensusPct: number;
  z3Timeout: number;
  theme: 'dark' | 'light' | 'system';
}

function clampStr(val: string, fallback: string, maxLen: number): string {
  const clean = (val || fallback).trim();
  return (clean || fallback).slice(0, maxLen);
}

function sanitizeTags(tags: string[]): string[] {
  return tags
    .map((t) => t.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 12);
}

export async function syncFirebaseUserProfile(input: {
  uid: string;
  name: string;
  email: string;
  engineeringTitle?: string;
  organization?: string;
  stackTags?: string[];
}): Promise<FirestoreUserProfile | null> {
  const path = `users/${input.uid}`;
  const ref = doc(db, 'users', input.uid);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload = {
        uid: input.uid.slice(0, 128),
        name: clampStr(input.name, 'Developer', 120),
        email: clampStr(input.email, 'user@codepilot.dev', 200),
        engineeringTitle: clampStr(input.engineeringTitle || 'Software Engineer', 'Software Engineer', 80),
        organization: clampStr(input.organization || 'personal-workspace', 'personal-workspace', 80),
        plan: 'Pro' as const,
        stackTags: sanitizeTags(input.stackTags || ['TypeScript', 'Python']),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return {
        uid: payload.uid,
        name: payload.name,
        email: payload.email,
        engineeringTitle: payload.engineeringTitle,
        organization: payload.organization,
        plan: payload.plan,
        stackTags: payload.stackTags,
      };
    }

    const existing = snap.data() as Partial<FirestoreUserProfile>;
    if (input.engineeringTitle || input.organization || input.stackTags || input.name) {
      const updates = {
        name: clampStr(input.name || existing.name || 'Developer', 'Developer', 120),
        engineeringTitle: clampStr(
          input.engineeringTitle || existing.engineeringTitle || 'Software Engineer',
          'Software Engineer',
          80
        ),
        organization: clampStr(
          input.organization || existing.organization || 'personal-workspace',
          'personal-workspace',
          80
        ),
        stackTags: sanitizeTags(input.stackTags || existing.stackTags || ['TypeScript', 'Python']),
        updatedAt: serverTimestamp(),
      };
      await updateDoc(ref, updates);
      return {
        uid: input.uid,
        name: updates.name,
        email: existing.email || input.email,
        engineeringTitle: updates.engineeringTitle,
        organization: updates.organization,
        plan: (existing.plan as 'Starter' | 'Pro' | 'Enterprise') || 'Pro',
        stackTags: updates.stackTags,
      };
    }

    return {
      uid: input.uid,
      name: existing.name || input.name,
      email: existing.email || input.email,
      engineeringTitle: existing.engineeringTitle || 'Software Engineer',
      organization: existing.organization || 'personal-workspace',
      plan: (existing.plan as 'Starter' | 'Pro' | 'Enterprise') || 'Pro',
      stackTags: existing.stackTags || ['TypeScript', 'Python'],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveFirebasePreferences(
  uid: string,
  prefs: Omit<FirestorePreferences, 'uid'>
): Promise<void> {
  const path = `users/${uid}/preferences/studio`;
  const ref = doc(db, 'users', uid, 'preferences', 'studio');
  try {
    const payload = {
      uid: uid.slice(0, 128),
      keymap: prefs.keymap,
      diffMode: prefs.diffMode,
      consensusPct: Math.min(100, Math.max(75, Math.round(prefs.consensusPct))),
      z3Timeout: Math.min(60000, Math.max(500, Math.round(prefs.z3Timeout))),
      theme: prefs.theme,
      updatedAt: serverTimestamp(),
    };
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const { uid: _u, ...updateFields } = payload;
      await updateDoc(ref, updateFields);
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
