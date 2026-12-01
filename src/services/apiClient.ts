import type {
  AppSource,
  InspectionReport,
  IntegrationConfigSummary,
  MeetEvent,
  ServiceDefinition,
  TrafficEventRecord,
  UserAccount,
} from '../types/inspection';

let authToken: string | null = null;

export function setApiToken(token: string | null) {
  authToken = token;
}

export function getApiToken(): string | null {
  return authToken;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> | undefined),
  };
  if (!(init.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }
  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `요청 처리 오류 (${res.status})`);
  }
  return data as T;
}

export async function loginWithAccount(identifier: string, password: string) {
  const data = await request<{ token: string; user: UserAccount }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier, password, appSource: 'inspector_portal' }),
  });
  authToken = data.token;
  return data;
}

export async function exchangeFirebaseSession(
  idToken: string,
  options?: { appSource?: AppSource; requestedRole?: 'client' | 'inspector'; isSignup?: boolean }
) {
  const data = await request<{
    token: string;
    user: UserAccount;
    firebase: { uid: string; email: string; emailVerified: boolean; provider: string };
  }>('/api/auth/firebase-session', {
    method: 'POST',
    body: JSON.stringify({
      idToken,
      appSource: options?.appSource || 'inspector_portal',
      requestedRole: options?.requestedRole,
      isSignup: options?.isSignup,
    }),
  });
  authToken = data.token;
  return data;
}

export async function fetchIntegrationConfig() {
  return request<IntegrationConfigSummary>('/api/integration/config');
}

export async function fetchTrafficEvents() {
  return request<{ events: TrafficEventRecord[] }>('/api/v1/events');
}

export async function ingestTrafficEvent(payload: {
  eventName: string;
  appSource?: AppSource;
  sessionId?: string;
  path: string;
  reportId?: string;
  metadataSummary?: string;
}) {
  return request<{ event: TrafficEventRecord }>('/api/v1/events/ingest', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function streamAiAssistantGateway(params: {
  prompt: string;
  reportId?: string;
  appSource?: AppSource;
  onDelta: (delta: string) => void;
}): Promise<{ fullText: string; model: string }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }
  const res = await fetch('/api/v1/ai/stream', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      prompt: params.prompt,
      reportId: params.reportId,
      appSource: params.appSource || 'inspector_portal',
    }),
  });
  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `AI 스트리밍 오류 (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalText = '';
  let finalModel = 'gemini-4-hydrogen';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonStr = trimmed.slice(5).trim();
      if (!jsonStr) continue;
      const payload = JSON.parse(jsonStr);
      if (payload.error) {
        throw new Error(payload.error);
      }
      if (payload.delta) {
        finalText += payload.delta;
        params.onDelta(payload.delta);
      }
      if (payload.done) {
        if (payload.fullText) finalText = payload.fullText;
        if (payload.model) finalModel = payload.model;
      }
    }
  }
  return { fullText: finalText, model: finalModel };
}

export async function logoutAccount() {
  try {
    await request('/api/auth/logout', { method: 'POST' });
  } finally {
    authToken = null;
  }
}

export async function fetchWorkspaceData() {
  return request<{
    user: UserAccount;
    users: UserAccount[];
    services: ServiceDefinition[];
    meetEvents: MeetEvent[];
    reports: InspectionReport[];
  }>('/api/workspace');
}

export async function createMeetEventRecord(payload: Partial<MeetEvent>) {
  return request<{ meetEvent: MeetEvent }>('/api/meet-events', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createReport(payload: Partial<InspectionReport>) {
  return request<{ report: InspectionReport }>('/api/reports', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateReport(reportId: string, payload: Partial<InspectionReport>) {
  return request<{ report: InspectionReport }>(`/api/reports/${encodeURIComponent(reportId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function addThirdPartyContact(
  reportId: string,
  payload: Record<string, unknown>
) {
  return request<{ report: InspectionReport }>(
    `/api/reports/${encodeURIComponent(reportId)}/contacts`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteThirdPartyContact(reportId: string, contactId: string) {
  return request<{ report: InspectionReport }>(
    `/api/reports/${encodeURIComponent(reportId)}/contacts/${encodeURIComponent(contactId)}`,
    { method: 'DELETE' }
  );
}

export async function uploadMediaFile(file: File | Blob, filename?: string) {
  const form = new FormData();
  form.append('file', file, filename || (file instanceof File ? file.name : 'capture.bin'));
  return request<{ url: string; mimeType: string; size: number; originalName: string }>(
    '/api/uploads',
    { method: 'POST', body: form }
  );
}

export async function attachReportMedia(
  reportId: string,
  payload: Record<string, unknown>
) {
  return request<{ report: InspectionReport }>(
    `/api/reports/${encodeURIComponent(reportId)}/media`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function updateReportMedia(
  reportId: string,
  mediaId: string,
  payload: { zone?: string; title?: string; note?: string }
) {
  return request<{ report: InspectionReport }>(
    `/api/reports/${encodeURIComponent(reportId)}/media/${encodeURIComponent(mediaId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteReportMedia(reportId: string, mediaId: string) {
  return request<{ report: InspectionReport }>(
    `/api/reports/${encodeURIComponent(reportId)}/media/${encodeURIComponent(mediaId)}`,
    { method: 'DELETE' }
  );
}

export async function submitReportForManagerReview(reportId: string, comment: string) {
  return request<{ report: InspectionReport }>(
    `/api/reports/${encodeURIComponent(reportId)}/submit`,
    {
      method: 'POST',
      body: JSON.stringify({ comment }),
    }
  );
}

export async function reviewReportAsManager(
  reportId: string,
  decision: 'approved' | 'revision_requested',
  comment: string
) {
  return request<{ report: InspectionReport }>(
    `/api/reports/${encodeURIComponent(reportId)}/manager-review`,
    {
      method: 'POST',
      body: JSON.stringify({ decision, comment }),
    }
  );
}

export async function reviewReportAsClient(
  reportId: string,
  decision: 'approved' | 'revision_requested',
  comment: string
) {
  return request<{ report: InspectionReport }>(
    `/api/reports/${encodeURIComponent(reportId)}/client-review`,
    {
      method: 'POST',
      body: JSON.stringify({ decision, comment }),
    }
  );
}

export async function downloadReportPdf(reportId: string, reportCode: string) {
  const headers: Record<string, string> = {};
  if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
  const res = await fetch(`/api/reports/${encodeURIComponent(reportId)}/pdf`, { headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'PDF 다운로드 권한이 없습니다.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Ohseyokr_${reportCode}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
