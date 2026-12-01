import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import {
  getAnalytics,
  isSupported as isAnalyticsSupported,
  logEvent,
  type Analytics,
} from 'firebase/analytics';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AiChatRecord,
  AppSource,
  InspectionReport,
  SyncedReportRecord,
  TrafficEventRecord,
} from '../types/inspection';

export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

let analyticsInstance: Analytics | null = null;
isAnalyticsSupported()
  .then((supported) => {
    if (supported && (firebaseConfig as { measurementId?: string }).measurementId) {
      analyticsInstance = getAnalytics(app);
    }
  })
  .catch(() => {
    analyticsInstance = null;
  });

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
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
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

// Startup Firestore connectivity probe
let connectionChecked = false;
export async function testFirestoreConnection(): Promise<boolean> {
  if (connectionChecked) return true;
  connectionChecked = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (client is offline).');
      return false;
    }
    return true;
  }
}
void testFirestoreConnection();

// Blueprint defensive clamping & ID sanitization (matching firebase-blueprint.json & firestore.rules)
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const SAFE_EVENT_NAME_REGEX = /^[a-z0-9_]+$/;

function sanitizeSafeId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  if (cleaned && SAFE_ID_REGEX.test(cleaned)) return cleaned;
  return `${fallbackPrefix}_${Date.now()}`;
}

function clampString(val: string, maxLen: number): string {
  return String(val || '').trim().slice(0, maxLen);
}

function sanitizeEventName(raw: string): string {
  const normalized = String(raw || 'page_view')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .slice(0, 80);
  return SAFE_EVENT_NAME_REGEX.test(normalized) && normalized.length >= 2
    ? normalized
    : 'app_event';
}

function timestampToIso(ts: unknown): string {
  if (!ts) return new Date().toISOString();
  if (typeof ts === 'string') return ts;
  if (typeof (ts as Timestamp).toDate === 'function') {
    return (ts as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

const SESSION_ID = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

export function getClientSessionId(): string {
  return SESSION_ID;
}

export function subscribeFirebaseUser(cb: (user: User | null) => void) {
  return onAuthStateChanged(auth, cb);
}

export async function getFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  if (!auth.currentUser) return null;
  return auth.currentUser.getIdToken(forceRefresh);
}

export async function syncFirebaseUserDocs(
  user: User,
  appSource: AppSource = 'inspector_portal',
  requestedRole: 'client' | 'inspector' = 'client'
): Promise<void> {
  if (!user.emailVerified || !user.email) {
    return;
  }
  const uid = sanitizeSafeId(user.uid, 'usr');
  const email = clampString(user.email, 160);
  const displayName = clampString(user.displayName || email.split('@')[0] || '사용자', 80);
  const providerRaw = user.providerData[0]?.providerId;
  const authProvider = providerRaw === 'google.com' ? 'google.com' : 'password';

  const role: 'client' | 'inspector' | 'admin' =
    email === 'uofficekr@gmail.com' || email === 'ohseyokr@gmail.com'
      ? 'admin'
      : email === 'wuaera@gmail.com'
        ? 'inspector'
        : requestedRole;

  const publicPath = `users/${uid}/public/profile`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'public', 'profile'),
      {
        uid,
        displayName,
        role,
        appSource,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, publicPath);
  }

  const privatePath = `users/${uid}/private/info`;
  try {
    await setDoc(
      doc(db, 'users', uid, 'private', 'info'),
      {
        uid,
        email,
        phone: clampString(user.phoneNumber || '', 40),
        authProvider,
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privatePath);
  }
}

export async function signInFirebaseWithEmail(
  email: string,
  password: string
): Promise<{ user: User; idToken: string }> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  const idToken = await cred.user.getIdToken();
  if (cred.user.emailVerified) {
    await syncFirebaseUserDocs(cred.user, 'inspector_portal').catch(() => {});
  }
  return { user: cred.user, idToken };
}

export async function registerFirebaseWithEmail(
  email: string,
  password: string,
  displayName: string,
  role: 'client' | 'inspector' = 'client'
): Promise<{ user: User; idToken: string; verificationSent: boolean }> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (displayName.trim()) {
    await updateProfile(cred.user, { displayName: clampString(displayName, 80) });
  }
  let verificationSent = false;
  try {
    await sendEmailVerification(cred.user);
    verificationSent = true;
  } catch {
    verificationSent = false;
  }
  const idToken = await cred.user.getIdToken();
  if (cred.user.emailVerified) {
    await syncFirebaseUserDocs(cred.user, 'inspector_portal', role).catch(() => {});
  }
  return { user: cred.user, idToken, verificationSent };
}

const basicGoogleProvider = new GoogleAuthProvider();
basicGoogleProvider.setCustomParameters({ prompt: 'select_account' });

export async function signInFirebaseWithGoogleBasic(): Promise<{ user: User; idToken: string }> {
  const cred = await signInWithPopup(auth, basicGoogleProvider);
  const idToken = await cred.user.getIdToken();
  await syncFirebaseUserDocs(cred.user, 'inspector_portal').catch(() => {});
  return { user: cred.user, idToken };
}

export async function signOutFirebaseAll(): Promise<void> {
  await signOut(auth);
}

export async function logCrossAppTrafficEvent(params: {
  eventName: string;
  path: string;
  appSource?: AppSource;
  reportId?: string;
  metadataSummary?: string;
  actorEmail?: string;
  apiBearerToken?: string | null;
}): Promise<void> {
  const eventName = sanitizeEventName(params.eventName);
  const pathVal = clampString(params.path || '/', 240);
  const appSource: AppSource = params.appSource || 'inspector_portal';
  const summary = params.metadataSummary ? clampString(params.metadataSummary, 500) : undefined;
  const reportId = params.reportId ? sanitizeSafeId(params.reportId, 'rpt') : undefined;

  if (analyticsInstance) {
    try {
      logEvent(analyticsInstance, eventName, {
        uid: auth.currentUser?.uid || 'portal_session',
        app_source: appSource,
        page_path: pathVal,
        report_id: reportId || '',
      });
    } catch {
      // Ignore analytics transport errors in restricted frames
    }
  }

  // Write to Firestore /traffic_events when verified Firebase Auth user is active
  if (auth.currentUser && auth.currentUser.emailVerified && auth.currentUser.email) {
    const uid = sanitizeSafeId(auth.currentUser.uid, 'usr');
    const evtId = sanitizeSafeId(`evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
    const docPath = `traffic_events/${evtId}`;
    const payload: Record<string, unknown> = {
      uid,
      actorEmail: clampString(auth.currentUser.email, 160),
      eventName,
      appSource,
      sessionId: sanitizeSafeId(SESSION_ID, 'sess'),
      path: pathVal,
      createdAt: serverTimestamp(),
    };
    if (reportId) payload.reportId = reportId;
    if (summary) payload.metadataSummary = summary;

    try {
      await setDoc(doc(db, 'traffic_events', evtId), payload);
    } catch (error) {
      // Surface structured FirestoreErrorInfo in console while keeping UI resilient
      try {
        handleFirestoreError(error, OperationType.CREATE, docPath);
      } catch {
        // Non-blocking telemetry
      }
    }
  }

  // Always forward to backend unified traffic ledger when session bearer is available
  if (params.apiBearerToken) {
    try {
      await fetch('/api/v1/events/ingest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.apiBearerToken}`,
        },
        body: JSON.stringify({
          eventName,
          appSource,
          sessionId: SESSION_ID,
          path: pathVal,
          reportId,
          metadataSummary: summary,
          actorEmail: params.actorEmail || auth.currentUser?.email || '',
        }),
      });
    } catch {
      // Non-blocking telemetry
    }
  }
}

export async function saveUserAiChatToFirestore(params: {
  prompt: string;
  response: string;
  model: string;
  reportId?: string;
  appSource?: AppSource;
}): Promise<string | null> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return null;
  const uid = sanitizeSafeId(user.uid, 'usr');
  const chatId = sanitizeSafeId(`chat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`);
  const docPath = `users/${uid}/ai_chats/${chatId}`;
  const payload: Record<string, unknown> = {
    uid,
    prompt: clampString(params.prompt, 4000),
    response: clampString(params.response, 12000),
    model: clampString(params.model || 'gemini-4-hydrogen', 80),
    appSource: params.appSource || 'inspector_portal',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.reportId) {
    payload.reportId = sanitizeSafeId(params.reportId, 'rpt');
  }
  try {
    await setDoc(doc(db, 'users', uid, 'ai_chats', chatId), payload);
    return chatId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function syncReportToFirestoreMirror(report: InspectionReport): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const uid = sanitizeSafeId(user.uid, 'usr');
  const reportId = sanitizeSafeId(report.id, 'rpt');
  const docPath = `synced_reports/${reportId}`;
  try {
    await setDoc(
      doc(db, 'synced_reports', reportId),
      {
        reportId,
        reportCode: clampString(report.reportCode, 64),
        serviceId: report.serviceId,
        serviceTitle: clampString(report.serviceTitle, 120),
        status: report.status,
        ownerUid: uid,
        inspectorUid: uid,
        overallSummary: clampString(report.overallSummary || '', 4000),
        updatedByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export function subscribeUserAiChats(
  uid: string,
  onData: (items: AiChatRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!auth.currentUser) return () => {};
  const safeUid = sanitizeSafeId(uid, 'usr');
  const path = `users/${safeUid}/ai_chats`;
  const q = query(collection(db, 'users', safeUid, 'ai_chats'), orderBy('createdAt', 'desc'), limit(25));
  return onSnapshot(
    q,
    (snap) => {
      const list: AiChatRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          uid: String(data.uid || safeUid),
          reportId: data.reportId ? String(data.reportId) : undefined,
          prompt: String(data.prompt || ''),
          response: String(data.response || ''),
          model: String(data.model || 'gemini-4-hydrogen'),
          appSource: (data.appSource || 'inspector_portal') as AppSource,
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e: any) {
        onError?.(e);
      }
    }
  );
}

export function subscribeFirestoreTrafficEvents(
  uid: string,
  isAdminEmail: boolean,
  onData: (items: TrafficEventRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!auth.currentUser) return () => {};
  const safeUid = sanitizeSafeId(uid, 'usr');
  const path = 'traffic_events';
  const q = isAdminEmail
    ? query(collection(db, 'traffic_events'), orderBy('createdAt', 'desc'), limit(40))
    : query(
        collection(db, 'traffic_events'),
        where('uid', '==', safeUid),
        orderBy('createdAt', 'desc'),
        limit(40)
      );
  return onSnapshot(
    q,
    (snap) => {
      const list: TrafficEventRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          uid: String(data.uid || ''),
          actorEmail: String(data.actorEmail || ''),
          eventName: String(data.eventName || ''),
          appSource: (data.appSource || 'inspector_portal') as AppSource,
          sessionId: String(data.sessionId || ''),
          path: String(data.path || '/'),
          reportId: data.reportId ? String(data.reportId) : undefined,
          metadataSummary: data.metadataSummary ? String(data.metadataSummary) : undefined,
          createdAt: timestampToIso(data.createdAt),
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e: any) {
        onError?.(e);
      }
    }
  );
}

export function subscribeSyncedReports(
  uid: string,
  isAdminEmail: boolean,
  onData: (items: SyncedReportRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!auth.currentUser) return () => {};
  const safeUid = sanitizeSafeId(uid, 'usr');
  const path = 'synced_reports';
  const q = isAdminEmail
    ? query(collection(db, 'synced_reports'), orderBy('updatedAt', 'desc'), limit(30))
    : query(
        collection(db, 'synced_reports'),
        where('ownerUid', '==', safeUid),
        orderBy('updatedAt', 'desc'),
        limit(30)
      );
  return onSnapshot(
    q,
    (snap) => {
      const list: SyncedReportRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          reportId: String(data.reportId || d.id),
          reportCode: String(data.reportCode || ''),
          serviceId: data.serviceId,
          serviceTitle: String(data.serviceTitle || ''),
          status: data.status,
          ownerUid: String(data.ownerUid || ''),
          inspectorUid: String(data.inspectorUid || ''),
          overallSummary: data.overallSummary ? String(data.overallSummary) : undefined,
          updatedByUid: String(data.updatedByUid || ''),
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e: any) {
        onError?.(e);
      }
    }
  );
}
