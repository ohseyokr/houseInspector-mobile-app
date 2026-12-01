import { useEffect, useState } from 'react';
import {
  exchangeFirebaseSession,
  fetchWorkspaceData,
  getApiToken,
  loginWithAccount,
  logoutAccount,
} from './services/apiClient';
import {
  signInWithGoogleWorkspace,
  signOutGoogleWorkspace,
  subscribeGoogleAuth,
  type GoogleSessionState,
} from './services/googleWorkspaceClient';
import {
  logCrossAppTrafficEvent,
  signOutFirebaseAll,
} from './services/firebaseClient';
import type {
  InspectionReport,
  MeetEvent,
  UserAccount,
} from './types/inspection';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { InspectorFieldWorkspace } from './components/InspectorFieldWorkspace';
import { SixServiceGalleryView } from './components/SixServiceGalleryView';
import { GoogleMeetHub } from './components/GoogleMeetHub';
import { OhseyokrIntegrationHub } from './components/OhseyokrIntegrationHub';
import { ReportPreviewModal } from './components/ReportPreviewModal';
import { FlutterPackageModal } from './components/FlutterPackageModal';
import { GoogleSignInButton } from './components/GoogleSignInButton';

type ActiveTab = 'gallery' | 'workspace' | 'meet' | 'integration';

const ALLOWED_BRIDGE_ORIGINS = new Set([
  'https://www.ohseyokr.com',
  'http://www.ohseyokr.com',
  'https://ohseyokr.com',
  'http://ohseyokr.com',
]);

export default function App() {
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [reports, setReports] = useState<InspectionReport[]>([]);
  const [meetEvents, setMeetEvents] = useState<MeetEvent[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string>('');
  const [previewReportId, setPreviewReportId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('gallery');
  const [flutterModalOpen, setFlutterModalOpen] = useState(false);

  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [googleSession, setGoogleSession] = useState<GoogleSessionState>({
    user: null,
    accessToken: null,
  });
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeGoogleAuth((session) => {
      setGoogleSession(session);
    });
    return () => unsub();
  }, []);

  const loadWorkspace = async () => {
    const data = await fetchWorkspaceData();
    setCurrentUser(data.user);
    setReports(data.reports);
    setMeetEvents(data.meetEvents);
    setSelectedReportId((prev) =>
      prev && data.reports.some((r) => r.id === prev)
        ? prev
        : data.reports[0]?.id || ''
    );
    return data.user;
  };

  const handleLogin = async (identifier: string, password: string) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await loginWithAccount(identifier, password);
      const loadedUser = await loadWorkspace();
      void logCrossAppTrafficEvent({
        eventName: 'portal_login',
        path: '/login',
        actorEmail: loadedUser.boundGmail,
        metadataSummary: `${loadedUser.username} 포털 로그인`,
        apiBearerToken: getApiToken(),
      });
    } catch (err: any) {
      setAuthError(err?.message || '로그인에 실패했습니다.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleFirebaseAuth = async (
    idToken: string,
    options?: {
      isSignup?: boolean;
      requestedRole?: 'client' | 'inspector';
      appSource?: 'ohseyokr_web' | 'inspector_portal' | 'flutter_android16';
    }
  ) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const exchanged = await exchangeFirebaseSession(idToken, {
        appSource: options?.appSource || 'inspector_portal',
        requestedRole: options?.requestedRole,
        isSignup: options?.isSignup,
      });
      await loadWorkspace();
      setCurrentUser(exchanged.user);
      void logCrossAppTrafficEvent({
        eventName: options?.isSignup ? 'sign_up' : 'firebase_login',
        path: '/auth/firebase-session',
        appSource: options?.appSource || 'inspector_portal',
        actorEmail: exchanged.user.boundGmail,
        metadataSummary: `${exchanged.firebase.provider} Firebase 세션 연동 완료`,
        apiBearerToken: getApiToken(),
      });
    } catch (err: any) {
      setAuthError(err?.message || 'Firebase 세션 인증에 실패했습니다.');
    } finally {
      setAuthLoading(false);
    }
  };

  // Stage 2: Support WebView / www.ohseyokr.com URL parameter & postMessage ID Token Handoff
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get('firebaseToken');
    if (urlToken) {
      const cleanUrl = window.location.pathname + window.location.hash;
      window.history.replaceState({}, '', cleanUrl);
      void handleFirebaseAuth(urlToken, { appSource: 'ohseyokr_web' });
    }

    const onMessage = (event: MessageEvent) => {
      if (
        event.origin !== window.location.origin &&
        !ALLOWED_BRIDGE_ORIGINS.has(event.origin)
      ) {
        return;
      }
      if (
        event.data &&
        event.data.type === 'OHSEYOKR_FIREBASE_TOKEN' &&
        typeof event.data.idToken === 'string'
      ) {
        void handleFirebaseAuth(event.data.idToken, {
          appSource:
            event.data.appSource === 'flutter_android16'
              ? 'flutter_android16'
              : 'ohseyokr_web',
        });
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const handleLogout = async () => {
    await logoutAccount();
    await signOutFirebaseAll().catch(() => {});
    setCurrentUser(null);
    setReports([]);
    setMeetEvents([]);
    setPreviewReportId(null);
  };

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    setGoogleError(null);
    try {
      const session = await signInWithGoogleWorkspace();
      setGoogleSession(session);
      const idToken = await session.user?.getIdToken().catch(() => null);
      if (idToken) {
        const res = await exchangeFirebaseSession(idToken, { appSource: 'inspector_portal' });
        setCurrentUser(res.user);
      }
    } catch (err: any) {
      setGoogleError(err?.message || 'Google 로그인에 실패했습니다.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogleWorkspace();
    setGoogleSession({ user: null, accessToken: null });
  };

  const handleReportUpdated = (updated: InspectionReport) => {
    setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
  };

  const handleReportCreated = (created: InspectionReport) => {
    setReports((prev) => [created, ...prev]);
    setSelectedReportId(created.id);
  };

  const handleEditInWorkspace = (report: InspectionReport) => {
    setSelectedReportId(report.id);
    setPreviewReportId(null);
    setActiveTab('workspace');
  };

  const handleTabSwitch = (nextTab: ActiveTab) => {
    setActiveTab(nextTab);
    if (currentUser) {
      void logCrossAppTrafficEvent({
        eventName: 'page_view',
        path: `/${nextTab}`,
        actorEmail: currentUser.boundGmail,
        metadataSummary: `탭 이동: ${nextTab}`,
        apiBearerToken: getApiToken(),
      });
    }
  };

  const previewReport = reports.find((r) => r.id === previewReportId) || null;

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
        {/* Strict 3-Zone Top Bar Contract */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
          <div className="mx-auto max-w-7xl px-4 sm:px-8 h-16 flex items-center justify-between gap-6">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                if (currentUser) handleTabSwitch('gallery');
              }}
              className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            >
              Ohseyokr Inspector
            </a>

            <nav className="hidden md:flex items-center gap-5 text-sm font-medium text-slate-600">
              <button
                type="button"
                onClick={() => currentUser && handleTabSwitch('gallery')}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                  currentUser && activeTab === 'gallery' ? 'text-slate-900 underline underline-offset-4' : ''
                }`}
              >
                6개 서비스 보고서
              </button>
              <button
                type="button"
                onClick={() => currentUser && handleTabSwitch('workspace')}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                  currentUser && activeTab === 'workspace' ? 'text-slate-900 underline underline-offset-4' : ''
                }`}
              >
                현장 워크스페이스
              </button>
              <button
                type="button"
                onClick={() => currentUser && handleTabSwitch('meet')}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                  currentUser && activeTab === 'meet' ? 'text-slate-900 underline underline-offset-4' : ''
                }`}
              >
                Google Meet·Gmail
              </button>
              <button
                type="button"
                onClick={() => currentUser && handleTabSwitch('integration')}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                  currentUser && activeTab === 'integration' ? 'text-slate-900 underline underline-offset-4' : ''
                }`}
              >
                Firebase·통합API
              </button>
              <button
                type="button"
                onClick={() => setFlutterModalOpen(true)}
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Android 16 Flutter
              </button>
            </nav>

            <div className="shrink-0">
              {currentUser ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  로그아웃
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setFlutterModalOpen(true)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Flutter 소스 패키지
                </button>
              )}
            </div>
          </div>
        </header>

        {!currentUser ? (
          <LoginView
            onLogin={handleLogin}
            onFirebaseAuth={handleFirebaseAuth}
            onOpenFlutterModal={() => setFlutterModalOpen(true)}
            loading={authLoading}
            error={authError}
          />
        ) : (
          <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-8 py-6 space-y-6">
            {/* Workspace Context & Role Switcher + Gmail OAuth Bar (Below Header) */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    {currentUser.displayName} · {currentUser.roleLabel}
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono-nums">
                    연동 Gmail: {currentUser.boundGmail}
                    {currentUser.firebaseUid ? ` · UID ${currentUser.firebaseUid.slice(0, 8)}...` : ''}
                  </p>
                </div>

                <div className="h-6 w-px bg-slate-200 hidden sm:block" />

                {/* Instant Role Switcher for Testing 2-Stage Approval Workflow */}
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      ['staff1', '인스펙터 (staff1)'],
                      ['manager1', '관리자 (manager1)'],
                      ['user1', '의뢰인 (user1)'],
                    ] as const
                  ).map(([uname, label]) => (
                    <button
                      key={uname}
                      type="button"
                      disabled={authLoading}
                      onClick={() => handleLogin(uname, '11111')}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        currentUser.username === uname
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <GoogleSignInButton
                  session={googleSession}
                  loading={googleLoading}
                  onSignIn={handleGoogleSignIn}
                  onSignOut={handleGoogleSignOut}
                  expectedGmail={currentUser.boundGmail}
                />
              </div>
            </div>

            {googleError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
                {googleError}
              </div>
            )}

            {/* Mobile Tab Bar inside Content Area for Small Screens */}
            <div className="md:hidden grid grid-cols-4 gap-1 p-1 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => handleTabSwitch('gallery')}
                className={`py-2 text-[11px] font-semibold rounded-md ${
                  activeTab === 'gallery' ? 'bg-white text-slate-900' : 'text-slate-600'
                }`}
              >
                6개 보고서
              </button>
              <button
                type="button"
                onClick={() => handleTabSwitch('workspace')}
                className={`py-2 text-[11px] font-semibold rounded-md ${
                  activeTab === 'workspace' ? 'bg-white text-slate-900' : 'text-slate-600'
                }`}
              >
                현장 업무
              </button>
              <button
                type="button"
                onClick={() => handleTabSwitch('meet')}
                className={`py-2 text-[11px] font-semibold rounded-md ${
                  activeTab === 'meet' ? 'bg-white text-slate-900' : 'text-slate-600'
                }`}
              >
                Meet·Gmail
              </button>
              <button
                type="button"
                onClick={() => handleTabSwitch('integration')}
                className={`py-2 text-[11px] font-semibold rounded-md ${
                  activeTab === 'integration' ? 'bg-white text-slate-900' : 'text-slate-600'
                }`}
              >
                통합API
              </button>
            </div>

            {activeTab === 'gallery' && (
              <SixServiceGalleryView
                reports={reports}
                currentUser={currentUser}
                onOpenPreview={(r) => setPreviewReportId(r.id)}
                onEditInWorkspace={handleEditInWorkspace}
              />
            )}

            {activeTab === 'workspace' && (
              <InspectorFieldWorkspace
                currentUser={currentUser}
                reports={reports}
                meetEvents={meetEvents}
                selectedReportId={selectedReportId}
                onSelectReport={setSelectedReportId}
                onReportUpdated={handleReportUpdated}
                onReportCreated={handleReportCreated}
                onOpenPreview={(r) => setPreviewReportId(r.id)}
              />
            )}

            {activeTab === 'meet' && (
              <GoogleMeetHub
                currentUser={currentUser}
                meetEvents={meetEvents}
                googleSession={googleSession}
                googleLoading={googleLoading}
                onGoogleSignIn={handleGoogleSignIn}
                onGoogleSignOut={handleGoogleSignOut}
                onRefreshWorkspace={async () => {
                  await loadWorkspace();
                }}
              />
            )}

            {activeTab === 'integration' && (
              <OhseyokrIntegrationHub
                currentUser={currentUser}
                reports={reports}
                googleSession={googleSession}
                onUserUpdated={setCurrentUser}
              />
            )}
          </main>
        )}

        <footer className="border-t border-slate-200 bg-white mt-auto">
          <div className="mx-auto max-w-7xl px-4 sm:px-8 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
            <span>© 2026 Ohseyokr · 유한회사 에어하이진 하우스인스펙터 현장 관리 시스템</span>
            <button
              type="button"
              onClick={() => setFlutterModalOpen(true)}
              className="font-medium text-slate-700 hover:text-slate-900 hover:underline"
            >
              Flutter Android 16 (API 36) 프로젝트 ZIP 내려받기
            </button>
          </div>
        </footer>

        <ReportPreviewModal
          report={previewReport}
          currentUser={
            currentUser || {
              uid: '',
              username: '',
              role: 'client',
              roleLabel: '',
              displayName: '',
              boundGmail: '',
              phone: '',
            }
          }
          googleSession={googleSession}
          onClose={() => setPreviewReportId(null)}
          onUpdated={handleReportUpdated}
          onEditInWorkspace={handleEditInWorkspace}
        />

        <FlutterPackageModal
          open={flutterModalOpen}
          onClose={() => setFlutterModalOpen(false)}
        />
      </div>
    </ErrorBoundary>
  );
}

