import React, { useState } from 'react';
import { Calendar, ExternalLink, Mail, Plus, RefreshCw, Video } from 'lucide-react';
import type { MeetEvent, UserAccount } from '../types/inspection';
import { OHSEYOKR_SERVICES } from '../types/inspection';
import {
  createLiveGoogleMeetEvent,
  fetchLiveGmailMessages,
  fetchLiveGoogleMeetEvents,
  type GoogleSessionState,
  type LiveGmailMessage,
  type LiveGoogleCalendarMeetEvent,
} from '../services/googleWorkspaceClient';
import { createMeetEventRecord } from '../services/apiClient';
import { GoogleSignInButton } from './GoogleSignInButton';
import { ConfirmActionModal } from './ConfirmActionModal';

interface GoogleMeetHubProps {
  currentUser: UserAccount;
  meetEvents: MeetEvent[];
  googleSession: GoogleSessionState;
  googleLoading: boolean;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onRefreshWorkspace: () => Promise<void>;
}

export const GoogleMeetHub: React.FC<GoogleMeetHubProps> = ({
  currentUser,
  meetEvents,
  googleSession,
  googleLoading,
  onGoogleSignIn,
  onGoogleSignOut,
  onRefreshWorkspace,
}) => {
  const [liveMeetEvents, setLiveMeetEvents] = useState<LiveGoogleCalendarMeetEvent[]>([]);
  const [liveEmails, setLiveEmails] = useState<LiveGmailMessage[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [newTitle, setNewTitle] = useState('[Google Meet] 의뢰인 주택 점검 사전 화상 상담');
  const [newAddress, setNewAddress] = useState('경기 성남시 분당구 판교역로 146');
  const [newServiceId, setNewServiceId] = useState(OHSEYOKR_SERVICES[0].id);
  const [newDate, setNewDate] = useState('2026-12-02T14:00');
  const [newNote, setNewNote] = useState('점검 범위, 열쇠 전달 및 사전 3자 약속 협의');
  const [confirmCreateOpen, setConfirmCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const handleSyncGoogleWorkspace = async () => {
    if (!googleSession.accessToken) return;
    setSyncing(true);
    setSyncError(null);
    try {
      const [events, mails] = await Promise.all([
        fetchLiveGoogleMeetEvents(googleSession.accessToken),
        fetchLiveGmailMessages(googleSession.accessToken),
      ]);
      setLiveMeetEvents(events);
      setLiveEmails(mails);
    } catch (err: any) {
      setSyncError(err?.message || 'Google Workspace 데이터 동기화 중 오류가 발생했습니다.');
    } finally {
      setSyncing(false);
    }
  };

  const handleConfirmCreateMeet = async () => {
    setCreating(true);
    setSyncError(null);
    try {
      let meetUri = '';
      let calendarEventId: string | undefined;
      const startDate = new Date(newDate);
      const endDate = new Date(startDate.getTime() + 30 * 60000);

      if (googleSession.accessToken) {
        const created = await createLiveGoogleMeetEvent(googleSession.accessToken, {
          summary: newTitle,
          description: `대상 주소: ${newAddress}\n메모: ${newNote}`,
          startIso: startDate.toISOString(),
          endIso: endDate.toISOString(),
          attendeeEmails: ['a4uprint@gmail.com', 'wuaera@gmail.com', 'uofficekr@gmail.com'],
        });
        meetUri = created.meetLink;
        calendarEventId = created.id;
      }

      await createMeetEventRecord({
        title: newTitle,
        serviceId: newServiceId,
        propertyAddress: newAddress,
        startTime: startDate.toISOString(),
        endTime: endDate.toISOString(),
        meetUri: meetUri || undefined,
        calendarEventId,
        source: calendarEventId ? 'google_calendar' : 'ohseyokr_sync',
        summaryNote: newNote,
      });

      await onRefreshWorkspace();
      if (googleSession.accessToken) {
        await handleSyncGoogleWorkspace();
      }
      setConfirmCreateOpen(false);
    } catch (err: any) {
      setSyncError(err?.message || 'Google Meet 일정 생성 실패');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Gmail 계정 연동 및 의뢰인 Google Meet 이벤트 허브
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            현재 로그인: {currentUser.displayName} ({currentUser.boundGmail}) · 의뢰인(a4uprint@gmail.com)과의 모든 Google Meet 화상 상담 이벤트를 조회하고 새 일정을 등록합니다.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <GoogleSignInButton
            session={googleSession}
            loading={googleLoading}
            onSignIn={onGoogleSignIn}
            onSignOut={onGoogleSignOut}
            expectedGmail={currentUser.boundGmail}
          />
          {googleSession.accessToken && (
            <button
              type="button"
              onClick={handleSyncGoogleWorkspace}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? '동기화 중...' : 'Gmail·Meet 실시간 동기화'}
            </button>
          )}
        </div>
      </div>

      {syncError && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {syncError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: All Google Meet Events */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  의뢰인 Google Meet 화상 상담 전체 이벤트 ({meetEvents.length}건)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ohseyokr 예약 연동 및 Google Calendar Meet 링크 기록
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {meetEvents.map((ev) => (
                <div key={ev.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono-nums">{ev.eventCode}</span>
                      <span>·</span>
                      <span>{ev.status === 'completed' ? '상담 완료' : '예정'}</span>
                      <span>·</span>
                      <span>{ev.source === 'google_calendar' ? 'Google Calendar API' : 'Ohseyokr 연동'}</span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{ev.title}</p>
                    <p className="mt-0.5 text-xs text-slate-600">{ev.propertyAddress}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      참여자: {ev.clientEmail} / {ev.inspectorEmail} ·{' '}
                      <span className="font-mono-nums">{ev.startTime.slice(0, 16).replace('T', ' ')}</span>
                    </p>
                    {ev.summaryNote && (
                      <p className="mt-1.5 text-xs text-slate-700 bg-slate-50 rounded-md px-2.5 py-1.5 border border-slate-200">
                        {ev.summaryNote}
                      </p>
                    )}
                  </div>
                  <a
                    href={ev.meetUri}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Video className="w-3.5 h-3.5" />
                    Meet 열기
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              ))}
            </div>
          </div>

          {liveMeetEvents.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-sm font-bold text-slate-900 pb-3 border-b border-slate-200">
                내 Google Calendar 실시간 Google Meet 이벤트 ({liveMeetEvents.length}건)
              </h3>
              <div className="divide-y divide-slate-100">
                {liveMeetEvents.map((ev) => (
                  <div key={ev.id} className="py-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{ev.summary}</p>
                      <p className="text-xs text-slate-500 font-mono-nums mt-0.5">
                        {ev.start.slice(0, 16).replace('T', ' ')} · 참석자 {ev.attendees.join(', ') || '없음'}
                      </p>
                    </div>
                    {ev.meetLink && (
                      <a
                        href={ev.meetLink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        참여
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Create Meet + Live Gmail Messages */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-slate-700" />
              새 Google Meet 상담 이벤트 등록
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Gmail 계정이 연결된 경우 Google Calendar에 실제 Google Meet 링크가 함께 생성됩니다.
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">일정 제목</label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">서비스 구분</label>
                  <select
                    value={newServiceId}
                    onChange={(e) => setNewServiceId(e.target.value as any)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                  >
                    {OHSEYOKR_SERVICES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.num} · {s.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">상담 시작 일시</label>
                  <input
                    type="datetime-local"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">점검 대상 주소</label>
                <input
                  type="text"
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">협의 메모</label>
                <textarea
                  rows={2}
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => setConfirmCreateOpen(true)}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
              >
                <Plus className="w-4 h-4" />
                Google Meet 상담 일정 생성
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Mail className="w-4 h-4 text-slate-700" />
              연결된 Gmail 최근 수신함
            </h3>
            {!googleSession.accessToken ? (
              <p className="mt-3 text-xs text-slate-500 leading-relaxed">
                상단의 <span className="font-semibold text-slate-700">Sign in with Google</span> 버튼으로
                본인 Gmail 계정에 로그인하면 실제 수신함 메일과 Google Calendar Meet 이벤트를 바로 불러옵니다.
              </p>
            ) : liveEmails.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                상단의 Gmail·Meet 실시간 동기화 버튼을 눌러 최근 메일을 조회하세요.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100">
                {liveEmails.map((m) => (
                  <div key={m.id} className="py-2.5">
                    <p className="text-xs font-semibold text-slate-900 truncate">{m.subject}</p>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">{m.from}</p>
                    <p className="text-[11px] text-slate-600 line-clamp-2 mt-1">{m.snippet}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmActionModal
        open={confirmCreateOpen}
        title="Google Meet 화상 상담 일정을 생성할까요?"
        description={
          googleSession.accessToken
            ? '연결된 Google Calendar에 새 일정을 생성하고 의뢰인(a4uprint@gmail.com)·인스펙터(wuaera@gmail.com)·관리자(uofficekr@gmail.com)를 초대합니다.'
            : '현재 Gmail 미연결 상태이므로 Ohseyokr 워크스페이스 일정에 Google Meet 상담 기록을 등록합니다.'
        }
        details={[`제목: ${newTitle}`, `대상 주소: ${newAddress}`, `일시: ${newDate.replace('T', ' ')}`]}
        confirmLabel="일정 생성 확인"
        busy={creating}
        onCancel={() => setConfirmCreateOpen(false)}
        onConfirm={handleConfirmCreateMeet}
      />
    </div>
  );
};
