import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { CardAspectRatio, CardFontId, CardState, CardThemeId, CardVisibility } from '../types/card';

export interface SavedCardRecord extends CardState {
  id: string;
  ownerId: string;
  archived: boolean;
  visibility: CardVisibility;
  imageKey: string;
  imageUrl: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ServerCard extends CardState {
  id: string;
  visibility: CardVisibility;
}

export interface UserWorkspaceRecord {
  ownerId: string;
  plan: 'starter' | 'pro';
  customWatermark: string;
}

export interface ServerUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  provider: 'local' | 'kontyra';
  hasPassword?: boolean;
  plan: 'starter' | 'pro';
  customWatermark: string;
  createdAt?: number;
}

export interface StorageStatus {
  r2Configured: boolean;
  publicUrlConfigured: boolean;
  bucketName: string;
  folderPrefix: string;
}

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

function sanitizeCardState(card: CardState): CardState {
  const validThemes: CardThemeId[] = [
    'midnight-dark',
    'warm-paper',
    'glass-gradient',
    'bold-monochrome',
    'ocean-dusk',
    'citrus-pop',
    'blueprint',
    'rose-clay',
  ];
  const validFonts: CardFontId[] = ['sans', 'serif', 'mono', 'book', 'condensed'];
  const validRatios: CardAspectRatio[] = ['1:1', '16:9'];

  const trimmedQuote = card.quote.trim().slice(0, 260);
  return {
    quote: trimmedQuote || 'Running a milestone beats jogging a few steps',
    author: card.author.trim().slice(0, 48),
    theme: validThemes.includes(card.theme) ? card.theme : 'midnight-dark',
    font: validFonts.includes(card.font) ? card.font : 'sans',
    aspectRatio: validRatios.includes(card.aspectRatio) ? card.aspectRatio : '1:1',
    showWatermark: Boolean(card.showWatermark),
    visibility: card.visibility === 'public' ? 'public' : 'private',
  };
}

// --- Firestore Helpers (Google / Firebase Auth users) ---

export async function ensureUserWorkspace(user: User): Promise<UserWorkspaceRecord> {
  const uid = sanitizeId(user.uid);
  const workspacePath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;

  let workspace: UserWorkspaceRecord = {
    ownerId: uid,
    plan: 'starter',
    customWatermark: '',
  };

  try {
    const workspaceRef = doc(db, 'users', uid);
    const snap = await getDoc(workspaceRef);

    if (!snap.exists()) {
      await setDoc(workspaceRef, {
        ownerId: uid,
        plan: 'starter',
        customWatermark: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const data = snap.data();
      workspace = {
        ownerId: uid,
        plan: data.plan === 'pro' ? 'pro' : 'starter',
        customWatermark: typeof data.customWatermark === 'string' ? data.customWatermark : '',
      };
    }
  } catch (error) {
    console.warn('Firestore workspace sync skipped:', error);
  }

  try {
    const privateRef = doc(db, 'users', uid, 'private', 'info');
    const privateSnap = await getDoc(privateRef);
    const safeEmail = (user.email || '').slice(0, 254);
    const safeName = (user.displayName || '').slice(0, 100);

    if (!privateSnap.exists()) {
      await setDoc(privateRef, {
        ownerId: uid,
        email: safeEmail,
        displayName: safeName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    console.warn('Firestore private profile sync skipped:', error);
  }

  return workspace;
}

export async function updateWorkspacePreferences(
  userId: string,
  patch: { plan?: 'starter' | 'pro'; customWatermark?: string }
): Promise<void> {
  const uid = sanitizeId(userId);
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.plan === 'starter' || patch.plan === 'pro') {
      payload.plan = patch.plan;
    }
    if (typeof patch.customWatermark === 'string') {
      payload.customWatermark = patch.customWatermark.trim().slice(0, 48);
    }
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateFirebasePrivateProfile(
  userId: string,
  displayName: string
): Promise<void> {
  const uid = sanitizeId(userId);
  const path = `users/${uid}/private/info`;
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
      displayName: displayName.trim().slice(0, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveCardToLibrary(
  userId: string,
  card: CardState,
  media?: { imageKey?: string; imageUrl?: string }
): Promise<string> {
  const uid = sanitizeId(userId);
  const clean = sanitizeCardState(card);
  const cardsCol = collection(db, 'users', uid, 'cards');
  const newCardRef = doc(cardsCol);
  const path = `users/${uid}/cards/${newCardRef.id}`;

  const imageKey = typeof media?.imageKey === 'string' ? media.imageKey.slice(0, 200) : '';
  const imageUrl = typeof media?.imageUrl === 'string' ? media.imageUrl.slice(0, 512) : '';

  try {
    await setDoc(newCardRef, {
      ownerId: uid,
      quote: clean.quote,
      author: clean.author,
      theme: clean.theme,
      font: clean.font,
      aspectRatio: clean.aspectRatio,
      showWatermark: clean.showWatermark,
      archived: false,
      visibility: clean.visibility,
      imageKey,
      imageUrl,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newCardRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function setFirestoreCardArchived(
  userId: string,
  cardId: string,
  archived: boolean
): Promise<void> {
  const uid = sanitizeId(userId);
  const cid = sanitizeId(cardId);
  const path = `users/${uid}/cards/${cid}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'cards', cid), {
      archived: Boolean(archived),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setFirestoreCardVisibility(
  userId: string,
  cardId: string,
  visibility: CardVisibility
): Promise<void> {
  const uid = sanitizeId(userId);
  const cid = sanitizeId(cardId);
  const path = `users/${uid}/cards/${cid}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'cards', cid), {
      visibility: visibility === 'public' ? 'public' : 'private',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function attachFirestoreCardImage(
  userId: string,
  cardId: string,
  imageKey: string,
  imageUrl: string
): Promise<void> {
  const uid = sanitizeId(userId);
  const cid = sanitizeId(cardId);
  const path = `users/${uid}/cards/${cid}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'cards', cid), {
      imageKey: imageKey.slice(0, 200),
      imageUrl: imageUrl.slice(0, 512),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSavedCard(
  userId: string,
  cardId: string
): Promise<void> {
  const uid = sanitizeId(userId);
  const cid = sanitizeId(cardId);
  const path = `users/${uid}/cards/${cid}`;

  try {
    await deleteDoc(doc(db, 'users', uid, 'cards', cid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeSavedCards(
  userId: string,
  onCards: (cards: SavedCardRecord[]) => void,
  onError: (error: Error) => void
): () => void {
  const uid = sanitizeId(userId);
  const path = `users/${uid}/cards`;
  const q = query(
    collection(db, 'users', uid, 'cards'),
    where('ownerId', '==', uid),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavedCardRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const createdAt = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
        const updatedAt = data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : Date.now();
        return {
          id: d.id,
          ownerId: typeof data.ownerId === 'string' ? data.ownerId : uid,
          quote: typeof data.quote === 'string' ? data.quote : '',
          author: typeof data.author === 'string' ? data.author : '',
          theme: data.theme as CardThemeId,
          font: data.font as CardFontId,
          aspectRatio: data.aspectRatio as CardAspectRatio,
          showWatermark: Boolean(data.showWatermark),
          archived: Boolean(data.archived),
          visibility: data.visibility === 'public' ? 'public' : 'private',
          imageKey: typeof data.imageKey === 'string' ? data.imageKey : '',
          imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : '',
          createdAtMs: createdAt,
          updatedAtMs: updatedAt,
        };
      });

      items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onCards(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

// --- Server Auth, Kontyra SSO, Account, Cards & R2 Media Helpers ---

async function parseApiResponse<T>(res: Response): Promise<T> {
  const json = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(json.error || 'Request failed.');
  }
  return json;
}

export async function apiGetKontyraAuthUrl(): Promise<string> {
  const res = await fetch('/api/auth/kontyra/url', { credentials: 'include' });
  const data = await parseApiResponse<{ url: string }>(res);
  return data.url;
}

export async function apiGetKontyraStatus(): Promise<{
  connected: boolean;
  token?: string;
  user?: ServerUser;
}> {
  const res = await fetch('/api/auth/kontyra/status', { credentials: 'include' });
  return parseApiResponse<{ connected: boolean; token?: string; user?: ServerUser }>(res);
}

export async function apiGetServerSession(token: string): Promise<ServerUser> {
  const res = await fetch('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseApiResponse<{ user: ServerUser }>(res);
  return data.user;
}

export async function apiKontyraLogout(): Promise<void> {
  await fetch('/api/auth/kontyra/logout', {
    method: 'POST',
    credentials: 'include',
  });
}

export async function apiSignUp(payload: {
  username: string;
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
}): Promise<{ token: string; user: ServerUser }> {
  const res = await fetch('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseApiResponse<{ token: string; user: ServerUser }>(res);
}

export async function apiSignIn(payload: {
  mode: 'username' | 'email';
  identifier: string;
  password: string;
}): Promise<{ token: string; user: ServerUser }> {
  const res = await fetch('/api/auth/signin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parseApiResponse<{
    token?: string;
    user?: ServerUser;
    needsPasswordSetup?: boolean;
    username?: string;
  }>(res);

  if (data.needsPasswordSetup) {
    const newPassword = window.prompt(
      `Account @${data.username || payload.identifier} was created with Google or Kontyra ID and doesn't have a password yet. Enter a new password (min 8 characters) to link it and sign in:`
    );
    if (!newPassword) {
      throw new Error('Password setup cancelled.');
    }
    const setRes = await fetch('/api/auth/set-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: payload.identifier, password: newPassword }),
    });
    return parseApiResponse<{ token: string; user: ServerUser }>(setRes);
  }

  return data as { token: string; user: ServerUser };
}

export async function apiSyncOAuthProfile(payload: {
  email: string;
  fullName: string;
  username?: string;
}): Promise<{ needsUsername: boolean; token?: string; user?: ServerUser }> {
  const res = await fetch('/api/auth/oauth-profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseApiResponse<{ needsUsername: boolean; token?: string; user?: ServerUser }>(res);
}

export interface UsernameCheckResult {
  valid: boolean;
  available: boolean;
  normalized: string;
  message: string;
}

export async function apiCheckUsername(
  username: string,
  token?: string | null
): Promise<UsernameCheckResult> {
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(
    `/api/auth/check-username?username=${encodeURIComponent(username)}`,
    { headers }
  );
  return parseApiResponse<UsernameCheckResult>(res);
}

export async function apiUpdateAccount(
  token: string,
  patch: {
    username?: string;
    fullName?: string;
    plan?: 'starter' | 'pro';
    customWatermark?: string;
  }
): Promise<ServerUser> {
  const res = await fetch('/api/account', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(patch),
  });
  const data = await parseApiResponse<{ user: ServerUser }>(res);
  return data.user;
}

export async function apiChangePassword(
  token: string,
  payload: {
    currentPassword?: string;
    newPassword: string;
    confirmPassword: string;
  }
): Promise<ServerUser> {
  const res = await fetch('/api/account/password', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await parseApiResponse<{ ok: boolean; user: ServerUser }>(res);
  return data.user;
}

export async function apiGetCards(token: string): Promise<SavedCardRecord[]> {
  const res = await fetch('/api/cards', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseApiResponse<{ cards: SavedCardRecord[] }>(res);
  return data.cards;
}

export async function apiSaveCard(
  token: string,
  card: CardState,
  media?: { imageKey?: string; imageUrl?: string }
): Promise<SavedCardRecord> {
  const clean = sanitizeCardState(card);
  const res = await fetch('/api/cards', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      ...clean,
      archived: false,
      imageKey: media?.imageKey || '',
      imageUrl: media?.imageUrl || '',
    }),
  });
  const data = await parseApiResponse<{ card: SavedCardRecord }>(res);
  return data.card;
}

export async function apiPatchCard(
  token: string,
  cardId: string,
  patch: {
    archived?: boolean;
    visibility?: CardVisibility;
    imageKey?: string;
    imageUrl?: string;
  }
): Promise<SavedCardRecord> {
  const res = await fetch(`/api/cards/${encodeURIComponent(cardId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(patch),
  });
  const data = await parseApiResponse<{ card: SavedCardRecord }>(res);
  return data.card;
}

export async function apiDeleteCard(token: string, cardId: string): Promise<void> {
  const res = await fetch(`/api/cards/${encodeURIComponent(cardId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  await parseApiResponse<{ deleted: boolean }>(res);
}

export async function apiFetchExploreCards(): Promise<ServerCard[]> {
  const res = await fetch('/api/explore');
  const data = await parseApiResponse<{ cards: ServerCard[] }>(res);
  return data.cards || [];
}

export async function apiUpdateWorkspace(
  token: string,
  patch: { plan: 'starter' | 'pro'; customWatermark: string }
): Promise<ServerUser> {
  const res = await fetch('/api/workspace', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(patch),
  });
  const data = await parseApiResponse<{ user: ServerUser }>(res);
  return data.user;
}

export async function apiGetStorageStatus(): Promise<StorageStatus> {
  const res = await fetch('/api/storage/status');
  return parseApiResponse<StorageStatus>(res);
}

export async function apiUploadCardPng(
  bearerToken: string,
  pngBase64: string
): Promise<{ imageKey: string; imageUrl: string; storage: 'r2' | 'local' }> {
  const res = await fetch('/api/media/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearerToken}`,
    },
    body: JSON.stringify({ pngBase64 }),
  });
  return parseApiResponse<{ imageKey: string; imageUrl: string; storage: 'r2' | 'local' }>(res);
}

export async function apiDeleteMedia(
  bearerToken: string,
  imageKey: string
): Promise<void> {
  const res = await fetch('/api/media/delete', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearerToken}`,
    },
    body: JSON.stringify({ imageKey }),
  });
  await parseApiResponse<{ deleted: boolean }>(res);
}
