import React, { useEffect, useState } from 'react';
import {
  Activity,
  Check,
  Code2,
  Copy,
  Database,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  AiChatRecord,
  AppSource,
  InspectionReport,
  IntegrationConfigSummary,
  SyncedReportRecord,
  TrafficEventRecord,
  UserAccount,
} from '../types/inspection';
import {
  exchangeFirebaseSession,
  fetchIntegrationConfig,
  fetchTrafficEvents,
  getApiToken,
  streamAiAssistantGateway,
} from '../services/apiClient';
import {
  auth,
  getFirebaseIdToken,
  logCrossAppTrafficEvent,
  saveUserAiChatToFirestore,
  subscribeFirestoreTrafficEvents,
  subscribeSyncedReports,
  subscribeUserAiChats,
  syncReportToFirestoreMirror,
} from '../services/firebaseClient';
import type { GoogleSessionState } from '../services/googleWorkspaceClient';

interface OhseyokrIntegrationHubProps {
  currentUser: UserAccount;
  reports: InspectionReport[];
  googleSession: GoogleSessionState;
  onUserUpdated: (user: UserAccount) => void;
}

export const OhseyokrIntegrationHub: React.FC<OhseyokrIntegrationHubProps> = ({
  currentUser,
  reports,
  googleSession,
  onUserUpdated,
}) => {
  const [config, setConfig] = useState<IntegrationConfigSummary | null>(null);
  const [backendEvents, setBackendEvents] = useState<TrafficEventRecord[]>([]);
  const [firestoreEvents, setFirestoreEvents] = useState<TrafficEventRecord[]>([]);
  const [syncedReports, setSyncedReports] = useState<SyncedReportRecord[]>([]);
  const [aiChats, setAiChats] = useState<AiChatRecord[]>([]);

  const [selectedReportId, setSelectedReportId] = useState<string>(reports[0]?.id || '');
  const [aiPrompt, setAiPrompt] = useState(
    '선택된 보고서의 현장 특이사항과 의뢰인 안내 요약을 3줄로 정리해 주세요.'
  );
  const [streamingText, setStreamingText] = useState('');
  const [streamingBusy, setStreamingBusy] = useState(false);

  const [busyAction, setBusyAction] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showSnippet, setShowSnippet] = useState(false);
  const [copied, setCopied] = useState(false);

  const firebaseUser = auth.currentUser || googleSession.user;

  const loadConfigAndEvents = async () => {
    try {
      const [cfg, evRes] = await Promise.all([
        fetchIntegrationConfig(),
        fetchTrafficEvents(),
      ]);
      setConfig(cfg);
      setBackendEvents(evRes.events);
    } catch (err: any) {
      setErrorMsg(err?.message || '통합 API 설정을 불러오지 못했습니다.');
    }
  };

  useEffect(() => {
    void loadConfigAndEvents();
  }, [currentUser.uid]);

  useEffect(() => {
    if (!firebaseUser) {
      setAiChats([]);
      setFirestoreEvents([]);
      setSyncedReports([]);
      return;
    }
    const isAdminEmail =
      firebaseUser.emailVerified &&
      (firebaseUser.email === 'uofficekr@gmail.com' ||
        firebaseUser.email === 'ohseyokr@gmail.com');

    const unsubChats = subscribeUserAiChats(
      firebaseUser.uid,
      (items) => setAiChats(items),
      (err) => setErrorMsg(err.message)
    );
    const unsubEvents = subscribeFirestoreTrafficEvents(
      firebaseUser.uid,
      Boolean(isAdminEmail),
      (items) => setFirestoreEvents(items),
      (err) => setErrorMsg(err.message)
    );
    const unsubReports = subscribeSyncedReports(
      firebaseUser.uid,
      Boolean(isAdminEmail),
      (items) => setSyncedReports(items),
      (err) => setErrorMsg(err.message)
    );

    return () => {
      unsubChats();
      unsubEvents();
      unsubReports();
    };
  }, [firebaseUser?.uid, firebaseUser?.emailVerified]);

  const handleExchangeFirebaseToken = async () => {
    setBusyAction(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const idToken = await getFirebaseIdToken(true);
      if (!idToken) {
        throw new Error('먼저 상단에서 Google OAuth 또는 이메일 로그인을 완료해 주세요.');
      }
      const res = await exchangeFirebaseSession(idToken, { appSource: 'inspector_portal' });
      onUserUpdated(res.user);
      setStatusMsg(
        `Firebase UID(${res.firebase.uid}) 세션이 서버와 동기화되었습니다 (${res.firebase.provider}).`
      );
      await loadConfigAndEvents();
    } catch (err: any) {
      setErrorMsg(err?.message || '세션 통합 실패');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSimulateOhseyokrEvent = async (source: AppSource) => {
    setBusyAction(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await logCrossAppTrafficEvent({
        eventName: source === 'ohseyokr_web' ? 'ohseyokr_web_visit' : 'flutter_field_sync',
        appSource: source,
        path: source === 'ohseyokr_web' ? 'https://www.ohseyokr.com/apply' : '/mobile/sync',
        reportId: selectedReportId || undefined,
        metadataSummary:
          source === 'ohseyokr_web'
            ? 'www.ohseyokr.com 방문 및 세션 브릿지 이벤트 기록'
            : 'Flutter Android 16 현장 보고서 동기화 이벤트 기록',
        actorEmail: currentUser.boundGmail,
        apiBearerToken: getApiToken(),
      });
      // Also ingest directly using apiClient token so backend ledger updates immediately
      const res = await fetchTrafficEvents();
      setBackendEvents(res.events);
      setStatusMsg(`${source} 트래픽 이벤트가 실시간 기록되었습니다.`);
    } catch (err: any) {
      setErrorMsg(err?.message || '이벤트 기록 실패');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSyncSelectedReportToFirestore = async () => {
    const target = reports.find((r) => r.id === selectedReportId) || reports[0];
    if (!target) return;
    setBusyAction(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      if (!firebaseUser || !firebaseUser.emailVerified) {
        throw new Error('이메일 인증이 완료된 Firebase 계정(Google OAuth 등) 로그인 시 Firestore 실시간 미러링이 동작합니다.');
      }
      await syncReportToFirestoreMirror(target);
      setStatusMsg(`${target.reportCode} 보고서가 Firestore (/synced_reports/${target.id})에 실시간 동기화되었습니다.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Firestore 보고서 동기화 실패');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRunAiStream = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiPrompt.trim()) return;
    setStreamingBusy(true);
    setStreamingText('');
    setErrorMsg(null);
    setStatusMsg(null);

    let accumulated = '';
    try {
      const { fullText, model } = await streamAiAssistantGateway({
        prompt: aiPrompt.trim(),
        reportId: selectedReportId || undefined,
        appSource: 'inspector_portal',
        onDelta: (delta) => {
          accumulated += delta;
          setStreamingText(accumulated);
        },
      });
      if (firebaseUser && firebaseUser.emailVerified) {
        await saveUserAiChatToFirestore({
          prompt: aiPrompt.trim(),
          response: fullText || accumulated,
          model,
          reportId: selectedReportId || undefined,
          appSource: 'inspector_portal',
        });
      }
      await loadConfigAndEvents();
      setStatusMsg('서버 SSE 게이트웨이 응답 및 Firestore 동기화가 완료되었습니다.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'SSE AI 게이트웨이 호출에 실패했습니다.');
    } finally {
      setStreamingBusy(false);
    }
  };

  const combinedEvents = (() => {
    const seen = new Set<string>();
    const merged: TrafficEventRecord[] = [];
    for (const ev of [...firestoreEvents, ...backendEvents]) {
      if (seen.has(ev.id)) continue;
      seen.add(ev.id);
      merged.push(ev);
    }
    return merged.slice(0, 30);
  })();

  const ohseyokrSnippet = `// www.ohseyokr.com 웹앱 통합 연동 스니펫 (Firebase + SSE + Analytics)
import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword } from 'firebase/auth';
import { getFirestore, collection, addDoc, serverTimestamp } from 'firebase/firestore';

const firebaseConfig = ${JSON.stringify(config?.firebaseConfig || {}, null, 2)};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
const API_BASE = '${typeof window !== 'undefined' ? window.location.origin : ''}';

export async function connectOhseyokrSession(appSource = 'ohseyokr_web') {
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) throw new Error('로그인이 필요합니다.');
  const res = await fetch(\`\${API_BASE}/api/auth/firebase-session\`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: \`Bearer \${idToken}\` },
    body: JSON.stringify({ appSource })
  });
  return res.json();
}`;

  const handleCopySnippet = async () => {
    await navigator.clipboard.writeText(ohseyokrSnippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            www.ohseyokr.com · Firebase 통합 세션 · 프로토콜 및 실시간 트래픽 허브
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            단일 Firebase 프로젝트({config?.firebaseConfig.projectId || 'gen-lang-client-0838886368'})를
            기준으로 Google OAuth·일반 로그인 세션, SSE AI 통신 게이트웨이, Firestore 실시간 동기화 및
            사용자 트래픽 이벤트를 통합 관리합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busyAction}
            onClick={handleExchangeFirebaseToken}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Firebase ID 토큰 세션 동기화
          </button>
          <button
            type="button"
            onClick={() => setShowSnippet((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Code2 className="w-3.5 h-3.5" />
            {showSnippet ? '연동 코드 닫기' : 'www.ohseyokr.com 연동 코드'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          {statusMsg}
        </div>
      )}

      {/* 4-Stage Status Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <p className="text-[11px] font-semibold text-slate-500">1단계 · 단일 Firebase 프로젝트</p>
          <p className="text-sm font-bold text-slate-900 font-mono-nums">
            {config?.firebaseConfig.projectId || 'gen-lang-client-0838886368'}
          </p>
          <p className="text-xs text-slate-600 break-all font-mono-nums">
            DB: {config?.firebaseConfig.firestoreDatabaseId || '로딩 중'}
          </p>
          <p className="text-[11px] text-slate-500">
            허용 Origin: www.ohseyokr.com, Android 16 Flutter
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <p className="text-[11px] font-semibold text-slate-500">2단계 · Auth 통합 세션</p>
          <p className="text-sm font-bold text-slate-900">
            {firebaseUser ? `${firebaseUser.email} (인증됨)` : `${currentUser.username} (포털 세션)`}
          </p>
          <p className="text-xs text-slate-600 font-mono-nums break-all">
            UID: {firebaseUser?.uid || currentUser.firebaseUid || currentUser.uid}
          </p>
          <p className="text-[11px] text-slate-500">
            이메일 인증: {firebaseUser ? (firebaseUser.emailVerified ? '완료' : '대기 중') : '로컬 테스트'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <p className="text-[11px] font-semibold text-slate-500">3단계 · SSE AI 통신 게이트웨이</p>
          <p className="text-sm font-bold text-slate-900">/api/v1/ai/stream</p>
          <p className="text-xs text-slate-600">
            서버측 Bearer 검증 + Gemini 4 Hydrogen 스트리밍
          </p>
          <p className="text-[11px] text-slate-500">
            Cloud Functions 템플릿(/firebase_functions/index.ts) 포함
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <p className="text-[11px] font-semibold text-slate-500">4단계 · Firestore & 트래픽</p>
          <p className="text-sm font-bold text-slate-900 font-mono-nums">
            이벤트 {combinedEvents.length}건 · 동기화 {syncedReports.length}건
          </p>
          <p className="text-xs text-slate-600">
            /traffic_events · /users/&#123;uid&#125;/ai_chats · /synced_reports
          </p>
          <p className="text-[11px] text-slate-500">
            onSnapshot 실시간 리스너 연결 {firebaseUser ? '활성' : 'Firebase 로그인 시 활성'}
          </p>
        </div>
      </div>

      {showSnippet && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                www.ohseyokr.com 웹앱 연결 코드 및 Firebase 콘솔 체크리스트
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Firebase 콘솔 &gt; Authentication &gt; 설정 &gt; 승인된 도메인에{' '}
                <span className="font-mono-nums font-semibold">www.ohseyokr.com</span>을 추가하고,
                로그인 방법에서 Google 및 이메일/비밀번호를 모두 활성화하세요.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopySnippet}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? '복사 완료' : '코드 복사'}
            </button>
          </div>
          <pre className="rounded-lg bg-slate-900 text-slate-100 p-4 text-[11px] overflow-x-auto leading-relaxed">
            <code>{ohseyokrSnippet}</code>
          </pre>
        </div>
      )}

      {/* Main 2-Column Workspace: SSE AI Gateway + Traffic & Sync Live Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Stage 3 SSE Gateway & users/{uid}/ai_chats */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-slate-700" />
                SSE AI 통신 게이트웨이 (/api/v1/ai/stream)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                서버가 인증 토큰과 보고서 맥락을 검증해 Gemini를 호출하고 결과를 Firestore{' '}
                <span className="font-mono-nums">users/&#123;uid&#125;/ai_chats</span>에 저장합니다.
              </p>
            </div>
          </div>

          <form onSubmit={handleRunAiStream} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                연결할 점검 보고서 (컨텍스트)
              </label>
              <select
                value={selectedReportId}
                onChange={(e) => setSelectedReportId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
              >
                {reports.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.reportCode} · {r.serviceTitle} ({r.status})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                AI 분석 요청 프롬프트
              </label>
              <textarea
                rows={3}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                placeholder="현장 점검 요약 또는 의뢰인 전달 문구 작성을 요청하세요."
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={streamingBusy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                {streamingBusy ? 'SSE 스트리밍 수신 중...' : 'SSE AI 게이트웨이 실행'}
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={handleSyncSelectedReportToFirestore}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <Database className="w-3.5 h-3.5" />
                선택 보고서 Firestore 미러 동기화
              </button>
            </div>
          </form>

          {streamingText && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-700">실시간 SSE 스트리밍 응답</p>
              <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                {streamingText}
              </p>
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 space-y-2.5">
            <p className="text-xs font-semibold text-slate-900">
              Firestore 실시간 AI 대화 이력 (users/&#123;uid&#125;/ai_chats · {aiChats.length}건)
            </p>
            {aiChats.length === 0 ? (
              <p className="text-xs text-slate-500">
                Google OAuth 또는 인증된 이메일 계정으로 로그인 후 AI 게이트웨이를 실행하면 여기에 실시간 반영됩니다.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {aiChats.map((c) => (
                  <div key={c.id} className="rounded-lg border border-slate-200 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-mono-nums">{c.model}</span>
                      <span className="font-mono-nums">{c.createdAt.slice(0, 16).replace('T', ' ')}</span>
                    </div>
                    <p className="font-semibold text-slate-900">{c.prompt}</p>
                    <p className="text-slate-600 line-clamp-3 whitespace-pre-wrap">{c.response}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Stage 4 Traffic & Synced Reports Real-Time Feed */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-slate-700" />
                크로스 앱 트래픽·로그인·행동 이벤트 실시간 스트림
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                www.ohseyokr.com · 현장 웹앱 · Flutter Android 16의 트래픽 이벤트를 통합 조회합니다.
              </p>
            </div>
            <button
              type="button"
              onClick={loadConfigAndEvents}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <RefreshCw className="w-3 h-3" />
              새로고침
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyAction}
              onClick={() => handleSimulateOhseyokrEvent('ohseyokr_web')}
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              + www.ohseyokr.com 방문 이벤트 기록
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={() => handleSimulateOhseyokrEvent('flutter_android16')}
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              + Flutter Android 16 동기화 이벤트 기록
            </button>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-80 overflow-y-auto">
            {combinedEvents.map((ev) => (
              <div key={ev.id} className="p-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 font-mono-nums">
                    {ev.eventName}
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono-nums">
                    {ev.appSource} · {ev.createdAt.slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
                <p className="text-slate-600">
                  {ev.actorEmail || ev.uid} · <span className="font-mono-nums">{ev.path}</span>
                </p>
                {ev.metadataSummary && (
                  <p className="text-[11px] text-slate-500">{ev.metadataSummary}</p>
                )}
              </div>
            ))}
          </div>

          {syncedReports.length > 0 && (
            <div className="pt-3 border-t border-slate-200 space-y-2">
              <p className="text-xs font-semibold text-slate-900">
                Firestore /synced_reports 실시간 미러 ({syncedReports.length}건)
              </p>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {syncedReports.map((sr) => (
                  <div
                    key={sr.reportId}
                    className="flex items-center justify-between text-xs border border-slate-200 rounded-lg px-3 py-2"
                  >
                    <span className="font-medium text-slate-800">
                      {sr.reportCode} · {sr.serviceTitle}
                    </span>
                    <span className="font-mono-nums text-[11px] text-slate-600">{sr.status}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
