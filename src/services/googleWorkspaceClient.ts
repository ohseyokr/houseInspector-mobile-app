import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, syncFirebaseUserDocs } from './firebaseClient';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/meetings.space.readonly',
];

const provider = new GoogleAuthProvider();
WORKSPACE_SCOPES.forEach((scope) => provider.addScope(scope));
provider.setCustomParameters({ prompt: 'select_account' });

// Strictly cache OAuth access token in memory only (never localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export interface GoogleSessionState {
  user: User | null;
  accessToken: string | null;
}

export function subscribeGoogleAuth(
  onUpdate: (state: GoogleSessionState) => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedAccessToken = null;
      onUpdate({ user: null, accessToken: null });
      return;
    }
    if (cachedAccessToken) {
      onUpdate({ user, accessToken: cachedAccessToken });
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onUpdate({ user, accessToken: null });
    }
  });
}

export async function signInWithGoogleWorkspace(): Promise<GoogleSessionState> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google 액세스 토큰을 가져오지 못했습니다. 팝업 허용 상태를 확인해 주세요.');
    }
    cachedAccessToken = credential.accessToken;
    void syncFirebaseUserDocs(result.user, 'inspector_portal').catch(() => {});
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleWorkspace(): Promise<void> {
  await signOut(auth);
  cachedAccessToken = null;
}

export function getCachedGoogleToken(): string | null {
  return cachedAccessToken;
}

export interface LiveGoogleCalendarMeetEvent {
  id: string;
  summary: string;
  description?: string;
  start: string;
  end: string;
  meetLink: string;
  attendees: string[];
  organizerEmail?: string;
}

export async function fetchLiveGoogleMeetEvents(
  accessToken: string
): Promise<LiveGoogleCalendarMeetEvent[]> {
  const timeMin = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=40&timeMin=${encodeURIComponent(timeMin)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Google Calendar 조회 오류 (${res.status})`);
  }
  const data = await res.json();
  const items = Array.isArray(data.items) ? data.items : [];
  return items
    .filter((ev: any) => ev.hangoutLink || ev.conferenceData?.entryPoints?.length)
    .map((ev: any) => {
      const videoEntry = ev.conferenceData?.entryPoints?.find(
        (ep: any) => ep.entryPointType === 'video'
      );
      return {
        id: ev.id,
        summary: ev.summary || '(제목 없는 Google Meet 일정)',
        description: ev.description || '',
        start: ev.start?.dateTime || ev.start?.date || '',
        end: ev.end?.dateTime || ev.end?.date || '',
        meetLink: ev.hangoutLink || videoEntry?.uri || '',
        attendees: (ev.attendees || []).map((a: any) => a.email).filter(Boolean),
        organizerEmail: ev.organizer?.email,
      };
    });
}

export async function createLiveGoogleMeetEvent(
  accessToken: string,
  input: {
    summary: string;
    description: string;
    startIso: string;
    endIso: string;
    attendeeEmails: string[];
  }
): Promise<LiveGoogleCalendarMeetEvent> {
  const res = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary: input.summary,
        description: input.description,
        start: { dateTime: input.startIso, timeZone: 'Asia/Seoul' },
        end: { dateTime: input.endIso, timeZone: 'Asia/Seoul' },
        attendees: input.attendeeEmails.map((email) => ({ email })),
        conferenceData: {
          createRequest: {
            requestId: `ohseyokr-${Date.now()}`,
            conferenceSolutionKey: { type: 'hangoutsMeet' },
          },
        },
      }),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Google Meet 생성 오류 (${res.status})`);
  }
  const ev = await res.json();
  return {
    id: ev.id,
    summary: ev.summary,
    description: ev.description,
    start: ev.start?.dateTime || '',
    end: ev.end?.dateTime || '',
    meetLink: ev.hangoutLink || '',
    attendees: (ev.attendees || []).map((a: any) => a.email).filter(Boolean),
    organizerEmail: ev.organizer?.email,
  };
}

export interface LiveGmailMessage {
  id: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  snippet: string;
}

export async function fetchLiveGmailMessages(
  accessToken: string
): Promise<LiveGmailMessage[]> {
  const listRes = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=8',
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!listRes.ok) {
    const err = await listRes.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Gmail 조회 오류 (${listRes.status})`);
  }
  const listData = await listRes.json();
  const refs = Array.isArray(listData.messages) ? listData.messages.slice(0, 8) : [];

  const details = await Promise.all(
    refs.map(async (m: { id: string }) => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Date`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (!msgRes.ok) return null;
      const msg = await msgRes.json();
      const headers: { name: string; value: string }[] = msg.payload?.headers || [];
      const findH = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
      return {
        id: msg.id,
        subject: findH('Subject') || '(제목 없음)',
        from: findH('From'),
        to: findH('To'),
        date: findH('Date'),
        snippet: msg.snippet || '',
      } as LiveGmailMessage;
    })
  );

  return details.filter((d): d is LiveGmailMessage => d !== null);
}

function encodeBase64UrlUtf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sendLiveGmailMessage(
  accessToken: string,
  input: { to: string; subject: string; bodyText: string }
): Promise<void> {
  const rawEmail = [
    `To: ${input.to}`,
    `Subject: =?UTF-8?B?${btoa(unescape(encodeURIComponent(input.subject)))}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    input.bodyText,
  ].join('\r\n');

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: encodeBase64UrlUtf8(rawEmail) }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Gmail 발송 오류 (${res.status})`);
  }
}
