import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Eye,
  Monitor,
  Pencil,
  PhoneCall,
  Plus,
  Send,
  Smartphone,
  Square,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import type {
  ChecklistItem,
  ContactMethod,
  InspectionReport,
  MeetEvent,
  ServiceId,
  ThirdPartyType,
  UserAccount,
} from '../types/inspection';
import { OHSEYOKR_SERVICES, REPORT_STATUS_META } from '../types/inspection';
import {
  addThirdPartyContact,
  attachReportMedia,
  createReport,
  deleteReportMedia,
  deleteThirdPartyContact,
  submitReportForManagerReview,
  updateReport,
  updateReportMedia,
  uploadMediaFile,
} from '../services/apiClient';

interface InspectorFieldWorkspaceProps {
  currentUser: UserAccount;
  reports: InspectionReport[];
  meetEvents: MeetEvent[];
  selectedReportId: string;
  onSelectReport: (id: string) => void;
  onReportUpdated: (report: InspectionReport) => void;
  onReportCreated: (report: InspectionReport) => void;
  onOpenPreview: (report: InspectionReport) => void;
}

const PARTY_TYPES: ThirdPartyType[] = [
  '세입자',
  '공인중개사',
  '관리사무소',
  '청소업체',
  '수리업체',
];
const CONTACT_METHODS: ContactMethod[] = ['전화', '문자/카카오톡', '이메일', '현장방문'];
const ZONES = [
  '현관·도어락',
  '거실·창호',
  '주방·싱크대',
  '욕실·배수',
  '보일러·설비',
  '발코니·외벽',
  '계량기·우편함',
];

export const InspectorFieldWorkspace: React.FC<InspectorFieldWorkspaceProps> = ({
  currentUser,
  reports,
  meetEvents,
  selectedReportId,
  onSelectReport,
  onReportUpdated,
  onReportCreated,
  onOpenPreview,
}) => {
  const activeReport =
    reports.find((r) => r.id === selectedReportId) || reports[0] || null;

  const [mobileShell, setMobileShell] = useState(false);
  const [sectionTab, setSectionTab] = useState<'contacts' | 'media' | 'report'>('contacts');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Media editing & revision states
  const [editingMediaId, setEditingMediaId] = useState<string | null>(null);
  const [editMediaZone, setEditMediaZone] = useState('');
  const [editMediaTitle, setEditMediaTitle] = useState('');
  const [editMediaNote, setEditMediaNote] = useState('');
  const [revisionNote, setRevisionNote] = useState('');
  const [newCheckZone, setNewCheckZone] = useState('');
  const [newCheckLabel, setNewCheckLabel] = useState('');

  useEffect(() => {
    setRevisionNote(activeReport?.revisionResponse || '');
    setEditingMediaId(null);
    if (activeReport?.status === 'revision_requested') {
      setSectionTab('report');
    }
  }, [activeReport?.id, activeReport?.status]);

  // New report modal / inline creator
  const [creatingNew, setCreatingNew] = useState(false);
  const [newServiceId, setNewServiceId] = useState<ServiceId>('general');
  const [newAddress, setNewAddress] = useState('경기 성남시 분당구 판교역로 146, 판교○○오피스텔');
  const [newUnit, setNewUnit] = useState('101동 1205호');
  const [newPropertyType, setNewPropertyType] = useState<'아파트' | '오피스텔'>('오피스텔');
  const [newMeetId, setNewMeetId] = useState(meetEvents[0]?.id || '');

  // 3rd-party contact form
  const [partyType, setPartyType] = useState<ThirdPartyType>('공인중개사');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactMethod, setContactMethod] = useState<ContactMethod>('전화');
  const [appointmentConfirmed, setAppointmentConfirmed] = useState(true);
  const [appointmentDateTime, setAppointmentDateTime] = useState('2026-12-01 15:30');
  const [meetingLocation, setMeetingLocation] = useState('');
  const [accessInstructions, setAccessInstructions] = useState('');
  const [contactMemo, setContactMemo] = useState('');

  // Field capture photo/video/text form
  const [mediaZone, setMediaZone] = useState(ZONES[0]);
  const [mediaTitle, setMediaTitle] = useState('');
  const [mediaNote, setMediaNote] = useState('');
  const [mediaMode, setMediaMode] = useState<'photo' | 'video' | 'smart_glasses_video'>('photo');
  const [cameraActive, setCameraActive] = useState(false);
  const [recordingVideo, setRecordingVideo] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const canEdit = currentUser.role === 'inspector' || currentUser.role === 'admin';

  const showMsg = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
  };

  const handleCreateReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const meet = meetEvents.find((m) => m.id === newMeetId);
      const res = await createReport({
        serviceId: newServiceId,
        propertyAddress: newAddress,
        propertyType: newPropertyType,
        unitNumber: newUnit,
        linkedMeetEventId: meet?.id,
        linkedMeetSummary: meet?.title,
        linkedMeetUri: meet?.meetUri,
      });
      onReportCreated(res.report);
      setCreatingNew(false);
      showMsg('ok', `새 현장 점검(${res.report.reportCode})이 생성되었습니다.`);
    } catch (err: any) {
      showMsg('err', err?.message || '새 점검 생성 실패');
    } finally {
      setBusy(false);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeReport) return;
    if (!contactName.trim() || !meetingLocation.trim()) {
      showMsg('err', '상대방 이름과 약속 장소를 입력해 주세요.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await addThirdPartyContact(activeReport.id, {
        partyType,
        contactName,
        contactPhone,
        contactMethod,
        appointmentConfirmed,
        appointmentDateTime,
        meetingLocation,
        accessInstructions,
        memo: contactMemo,
      });
      onReportUpdated(res.report);
      setContactName('');
      setContactPhone('');
      setMeetingLocation('');
      setAccessInstructions('');
      setContactMemo('');
      showMsg('ok', `[${partyType}] 사전 연락 및 약속 장소 기록이 저장되었습니다.`);
    } catch (err: any) {
      showMsg('err', err?.message || '연락 기록 저장 실패');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteContact = async (contactId: string) => {
    if (!activeReport) return;
    setBusy(true);
    try {
      const res = await deleteThirdPartyContact(activeReport.id, contactId);
      onReportUpdated(res.report);
    } finally {
      setBusy(false);
    }
  };

  const stopCameraStream = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
    setRecordingVideo(false);
    setRecordSeconds(0);
  };

  const startCamera = async (withAudio: boolean) => {
    setFeedback(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: withAudio,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      showMsg('err', '브라우저 카메라 권한을 사용할 수 없습니다. 아래 파일 선택/업로드를 이용해 주세요.');
    }
  };

  const capturePhotoFromCamera = async () => {
    if (!videoRef.current || !activeReport) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.88)
    );
    if (!blob) return;
    setBusy(true);
    try {
      const uploaded = await uploadMediaFile(blob, `capture_${Date.now()}.jpg`);
      const res = await attachReportMedia(activeReport.id, {
        type: 'photo',
        zone: mediaZone,
        title: mediaTitle.trim() || `${mediaZone} 현장 촬영 사진`,
        url: uploaded.url,
        mimeType: uploaded.mimeType,
        note: mediaNote.trim() || '현장 카메라 실시간 촬영 기록',
      });
      onReportUpdated(res.report);
      setMediaTitle('');
      setMediaNote('');
      stopCameraStream();
      showMsg('ok', '현장 촬영 사진과 텍스트 기록이 저장되었습니다.');
    } catch (err: any) {
      showMsg('err', err?.message || '사진 저장 실패');
    } finally {
      setBusy(false);
    }
  };

  const startVideoRecording = async () => {
    if (!streamRef.current) {
      await startCamera(true);
    }
    if (!streamRef.current || !activeReport) return;
    chunksRef.current = [];
    const recorder = new MediaRecorder(streamRef.current);
    recorderRef.current = recorder;
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunksRef.current.push(ev.data);
    };
    recorder.onstop = async () => {
      const blob = new Blob(chunksRef.current, { type: 'video/webm' });
      const dur = recordSeconds;
      stopCameraStream();
      setBusy(true);
      try {
        const uploaded = await uploadMediaFile(blob, `video_${Date.now()}.webm`);
        const res = await attachReportMedia(activeReport.id, {
          type: mediaMode === 'smart_glasses_video' ? 'smart_glasses_video' : 'video',
          zone: mediaZone,
          title: mediaTitle.trim() || `${mediaZone} 현장 녹화 영상`,
          url: uploaded.url,
          mimeType: uploaded.mimeType,
          durationSec: dur || 5,
          note: mediaNote.trim() || '현장 녹화 영상 및 상태 기록 저장',
        });
        onReportUpdated(res.report);
        setMediaTitle('');
        setMediaNote('');
        showMsg('ok', '현장 녹화 영상과 텍스트 기록이 저장되었습니다.');
      } catch (err: any) {
        showMsg('err', err?.message || '영상 저장 실패');
      } finally {
        setBusy(false);
      }
    };
    recorder.start();
    setRecordingVideo(true);
    setRecordSeconds(0);
    timerRef.current = window.setInterval(() => {
      setRecordSeconds((s) => s + 1);
    }, 1000);
  };

  const stopVideoRecording = () => {
    recorderRef.current?.stop();
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeReport) return;
    setBusy(true);
    setFeedback(null);
    try {
      const uploaded = await uploadMediaFile(file);
      const isVideo = file.type.startsWith('video/');
      const res = await attachReportMedia(activeReport.id, {
        type: isVideo ? (mediaMode === 'smart_glasses_video' ? 'smart_glasses_video' : 'video') : 'photo',
        zone: mediaZone,
        title: mediaTitle.trim() || file.name,
        url: uploaded.url,
        mimeType: uploaded.mimeType,
        note: mediaNote.trim() || '현장 촬영 미디어 파일 업로드 및 메모 저장',
      });
      onReportUpdated(res.report);
      setMediaTitle('');
      setMediaNote('');
      showMsg('ok', `${isVideo ? '영상' : '사진'} 파일과 현장 기록이 저장되었습니다.`);
    } catch (err: any) {
      showMsg('err', err?.message || '업로드 실패');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleChecklistChange = async (
    itemId: string,
    patch: Partial<ChecklistItem>
  ) => {
    if (!activeReport || !canEdit) return;
    const nextChecklist = activeReport.checklist.map((item) =>
      item.id === itemId ? { ...item, ...patch } : item
    );
    const optimistic = { ...activeReport, checklist: nextChecklist };
    onReportUpdated(optimistic);
  };

  const handleAddChecklistItem = () => {
    if (!activeReport || !canEdit) return;
    if (!newCheckZone.trim() || !newCheckLabel.trim()) {
      showMsg('err', '추가할 점검 구역과 항목 설명을 입력해 주세요.');
      return;
    }
    const added: ChecklistItem = {
      id: `chk_${Date.now()}`,
      zone: newCheckZone.trim(),
      itemLabel: newCheckLabel.trim(),
      status: 'ok',
      statusText: '특이사항 없음',
      inspectorNote: '',
    };
    onReportUpdated({
      ...activeReport,
      checklist: [...activeReport.checklist, added],
    });
    setNewCheckZone('');
    setNewCheckLabel('');
  };

  const handleDeleteChecklistItem = (itemId: string) => {
    if (!activeReport || !canEdit) return;
    onReportUpdated({
      ...activeReport,
      checklist: activeReport.checklist.filter((c) => c.id !== itemId),
    });
  };

  const handleSaveMediaEdit = async (mediaId: string) => {
    if (!activeReport) return;
    setBusy(true);
    try {
      const res = await updateReportMedia(activeReport.id, mediaId, {
        zone: editMediaZone,
        title: editMediaTitle,
        note: editMediaNote,
      });
      onReportUpdated(res.report);
      setEditingMediaId(null);
      showMsg('ok', '현장 사진/영상 기록이 수정되었습니다.');
    } catch (err: any) {
      showMsg('err', err?.message || '미디어 기록 수정 실패');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteMedia = async (mediaId: string) => {
    if (!activeReport) return;
    setBusy(true);
    try {
      const res = await deleteReportMedia(activeReport.id, mediaId);
      onReportUpdated(res.report);
      showMsg('ok', '선택한 미디어 기록이 삭제되었습니다.');
    } catch (err: any) {
      showMsg('err', err?.message || '미디어 삭제 실패');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveReportDraft = async () => {
    if (!activeReport) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await updateReport(activeReport.id, {
        serviceId: activeReport.serviceId,
        serviceTitle: activeReport.serviceTitle,
        propertyAddress: activeReport.propertyAddress,
        unitNumber: activeReport.unitNumber,
        checklist: activeReport.checklist,
        serviceSpecificData: activeReport.serviceSpecificData,
        overallSummary: activeReport.overallSummary,
        recommendedActions: activeReport.recommendedActions,
        revisionResponse: revisionNote,
      });
      onReportUpdated(res.report);
      showMsg('ok', '상세 점검보고서 수정 내용이 저장되었습니다.');
    } catch (err: any) {
      showMsg('err', err?.message || '저장 실패');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitToManager = async () => {
    if (!activeReport) return;
    const isResubmit = activeReport.status === 'revision_requested';
    setBusy(true);
    setFeedback(null);
    try {
      await updateReport(activeReport.id, {
        propertyAddress: activeReport.propertyAddress,
        unitNumber: activeReport.unitNumber,
        checklist: activeReport.checklist,
        serviceSpecificData: activeReport.serviceSpecificData,
        overallSummary: activeReport.overallSummary,
        recommendedActions: activeReport.recommendedActions,
        revisionResponse: revisionNote,
      });
      const res = await submitReportForManagerReview(
        activeReport.id,
        revisionNote.trim() ||
          (isResubmit
            ? '웹앱관리자 보완요청 사항 수정·보완 완료 후 재제출'
            : '인스펙터 현장 기록 및 6개 서비스 상세 보고서 작성 완료 — 웹앱관리자 미리보기 리뷰 요청')
      );
      onReportUpdated(res.report);
      showMsg(
        'ok',
        isResubmit
          ? '수정 보완된 보고서가 웹앱관리자 미리보기 리뷰로 재제출되었습니다.'
          : '웹앱관리자에게 미리보기 리뷰가 자동 공유되었습니다.'
      );
      onOpenPreview(res.report);
    } catch (err: any) {
      showMsg('err', err?.message || '제출 실패');
    } finally {
      setBusy(false);
    }
  };

  const revisionReports = reports.filter((r) => r.status === 'revision_requested');
  const serviceDef = activeReport
    ? OHSEYOKR_SERVICES.find((s) => s.id === activeReport.serviceId)
    : undefined;

  return (
    <div className="space-y-6">
      {/* Workspace Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            현장 작업 대상 · {currentUser.displayName} ({currentUser.boundGmail})
          </p>
          <h2 className="text-base font-bold text-slate-900 mt-0.5">
            하우스인스펙터 현장 업무 워크스페이스
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Segmented layout toggle: Desktop vs Android 16 Mobile Shell */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setMobileShell(false)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                !mobileShell ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              데스크톱 뷰
            </button>
            <button
              type="button"
              onClick={() => setMobileShell(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mobileShell ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              Android 16 모바일 뷰
            </button>
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={() => setCreatingNew((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              새 현장 점검 시작
            </button>
          )}
        </div>
      </div>

      {/* New Inspection Creator */}
      {creatingNew && canEdit && (
        <form
          onSubmit={handleCreateReport}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-sm font-bold text-slate-900">신규 현장 점검 및 보고서 생성 (6개 서비스 선택)</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">서비스 유형 (6종)</label>
              <select
                value={newServiceId}
                onChange={(e) => setNewServiceId(e.target.value as ServiceId)}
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
              <label className="block text-xs font-medium text-slate-700 mb-1">주택 유형</label>
              <select
                value={newPropertyType}
                onChange={(e) => setNewPropertyType(e.target.value as any)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
              >
                <option value="아파트">아파트</option>
                <option value="오피스텔">오피스텔</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">동·호수</label>
              <input
                type="text"
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">연동 Google Meet 상담</label>
              <select
                value={newMeetId}
                onChange={(e) => setNewMeetId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
              >
                {meetEvents.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.eventCode} · {m.title.slice(0, 26)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">점검 대상 주소</label>
            <input
              type="text"
              value={newAddress}
              onChange={(e) => setNewAddress(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              required
            />
          </div>
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setCreatingNew(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
            >
              현장 점검 생성
            </button>
          </div>
        </form>
      )}

      {revisionReports.length > 0 && canEdit && (
        <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-700 mt-0.5 shrink-0" />
            <div className="text-xs text-rose-900">
              <p className="font-bold">
                웹앱관리자 보완 요청 건 {revisionReports.length}건이 대기 중입니다.
              </p>
              <p className="mt-0.5 text-rose-800">
                보완 요청 사유를 확인하고 사진·영상·점검표·소견을 수정 보완한 뒤 웹앱관리자에게 재제출해 주세요.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {revisionReports.map((rev) => (
              <button
                key={rev.id}
                type="button"
                onClick={() => {
                  onSelectReport(rev.id);
                  setSectionTab('report');
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  activeReport?.id === rev.id
                    ? 'bg-rose-700 text-white border-rose-700'
                    : 'bg-white text-rose-800 border-rose-300 hover:bg-rose-100'
                }`}
              >
                {rev.reportCode} 보완하기
              </button>
            ))}
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Main Layout: Desktop Grid OR Centered Android 16 Device Shell */}
      <div
        className={
          mobileShell
            ? 'mx-auto max-w-[430px] rounded-[28px] border-[8px] border-slate-900 bg-slate-50 shadow-2xl overflow-hidden'
            : 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'
        }
      >
        {/* Assignment Selector Sidebar (Desktop) or Top Dropdown (Mobile Shell) */}
        <div
          className={
            mobileShell
              ? 'bg-white border-b border-slate-200 p-4'
              : 'lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-2'
          }
        >
          <p className="text-xs font-bold text-slate-900 mb-2">
            점검 목록 및 보고서 선택 ({reports.length}건)
          </p>
          {mobileShell ? (
            <select
              value={activeReport?.id || ''}
              onChange={(e) => onSelectReport(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white font-medium"
            >
              {reports.map((r) => (
                <option key={r.id} value={r.id}>
                  [{REPORT_STATUS_META[r.status].shortLabel}] {r.serviceTitle} ({r.unitNumber})
                </option>
              ))}
            </select>
          ) : (
            <div className="space-y-2 max-h-[680px] overflow-y-auto pr-1">
              {reports.map((r) => {
                const selected = r.id === activeReport?.id;
                const meta = REPORT_STATUS_META[r.status];
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onSelectReport(r.id)}
                    className={`w-full text-left rounded-lg border p-3.5 transition-colors ${
                      selected
                        ? 'border-slate-900 bg-slate-50'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="font-mono-nums">{r.reportCode}</span>
                      <span
                        className={
                          r.status === 'approved'
                            ? 'font-semibold text-emerald-700'
                            : r.status === 'pending_client'
                              ? 'font-semibold text-blue-700'
                              : r.status === 'pending_manager'
                                ? 'font-semibold text-amber-700'
                                : r.status === 'revision_requested'
                                  ? 'font-semibold text-rose-700'
                                  : 'font-semibold text-slate-600'
                        }
                      >
                        {meta.shortLabel}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-bold text-slate-900">{r.serviceTitle}</p>
                    <p className="mt-0.5 text-xs text-slate-600 truncate">
                      {r.propertyAddress} {r.unitNumber}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500 font-mono-nums">
                      3자 연락 {r.thirdPartyContacts.length}건 · 미디어 {r.mediaRecords.length}건
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Active Inspection Field Editor */}
        {activeReport && (
          <div className={mobileShell ? 'p-4 space-y-4' : 'lg:col-span-8 space-y-5'}>
            {/* Active Report Summary Header */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono-nums">{activeReport.reportCode}</span>
                  <span>·</span>
                  <span
                    className={
                      activeReport.status === 'revision_requested'
                        ? 'font-semibold text-rose-700'
                        : ''
                    }
                  >
                    {REPORT_STATUS_META[activeReport.status].label}
                  </span>
                </div>
                <h3 className="mt-1 text-base font-bold text-slate-900 truncate">
                  {activeReport.serviceTitle}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {activeReport.propertyAddress} {activeReport.unitNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenPreview(activeReport)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Eye className="w-3.5 h-3.5" />
                웹앱 미리보기 리뷰
              </button>
            </div>

            {activeReport.status === 'revision_requested' && (
              <div className="bg-white border border-rose-300 rounded-xl p-5 space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-rose-700 mt-0.5 shrink-0" />
                  <div className="text-xs space-y-1">
                    <p className="font-bold text-rose-900">
                      보완 요청 사유 확인 (
                      {activeReport.clientReview?.decision === 'revision_requested'
                        ? `${activeReport.clientReview.actorName} · 의뢰인`
                        : `${activeReport.managerReview?.actorName || '웹앱관리자'} · ${activeReport.managerReview?.actorGmail || 'uofficekr@gmail.com'}`}
                      )
                    </p>
                    <p className="text-slate-800 leading-relaxed bg-rose-50 border border-rose-200 rounded-lg p-3">
                      {activeReport.clientReview?.decision === 'revision_requested'
                        ? activeReport.clientReview.comment
                        : activeReport.managerReview?.comment || '보완이 필요합니다.'}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono-nums">
                      요청 일시:{' '}
                      {(
                        activeReport.clientReview?.decision === 'revision_requested'
                          ? activeReport.clientReview.timestamp
                          : activeReport.managerReview?.timestamp || activeReport.updatedAt
                      )
                        .slice(0, 16)
                        .replace('T', ' ')}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSectionTab('contacts')}
                    className="px-3 py-1.5 text-[11px] font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md"
                  >
                    1. 사전 3자 연락 수정
                  </button>
                  <button
                    type="button"
                    onClick={() => setSectionTab('media')}
                    className="px-3 py-1.5 text-[11px] font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md"
                  >
                    2. 사진·영상 추가/수정
                  </button>
                  <button
                    type="button"
                    onClick={() => setSectionTab('report')}
                    className="px-3 py-1.5 text-[11px] font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md"
                  >
                    3. 보고서·소견 보완 및 재제출
                  </button>
                </div>
              </div>
            )}

            {/* Section Tabs */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setSectionTab('contacts')}
                className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap truncate ${
                  sectionTab === 'contacts'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                1. 사전 3자 연락·약속
              </button>
              <button
                type="button"
                onClick={() => setSectionTab('media')}
                className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap truncate ${
                  sectionTab === 'media'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                2. 사진·영상·텍스트
              </button>
              <button
                type="button"
                onClick={() => setSectionTab('report')}
                className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap truncate ${
                  sectionTab === 'report'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                3. 6개 서비스 보고서
              </button>
            </div>

            {/* TAB 1: Pre-Visit 3rd Party Contact & Meeting Location */}
            {sectionTab === 'contacts' && (
              <div className="space-y-5">
                {canEdit && (
                  <form
                    onSubmit={handleAddContact}
                    className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                  >
                    <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <PhoneCall className="w-4 h-4 text-slate-700" />
                      방문 예약 전 3자 사전 연락 및 약속 장소 기록
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          3자 대상 구분
                        </label>
                        <select
                          value={partyType}
                          onChange={(e) => setPartyType(e.target.value as ThirdPartyType)}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                        >
                          {PARTY_TYPES.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          담당자 / 성함
                        </label>
                        <input
                          type="text"
                          value={contactName}
                          onChange={(e) => setContactName(e.target.value)}
                          placeholder="예: 박팀장 / 김세입자"
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          연락처
                        </label>
                        <input
                          type="text"
                          value={contactPhone}
                          onChange={(e) => setContactPhone(e.target.value)}
                          placeholder="010-0000-0000"
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-nums"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          연락 수단
                        </label>
                        <select
                          value={contactMethod}
                          onChange={(e) => setContactMethod(e.target.value as ContactMethod)}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                        >
                          {CONTACT_METHODS.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          약속 확정 여부
                        </label>
                        <select
                          value={appointmentConfirmed ? 'yes' : 'no'}
                          onChange={(e) => setAppointmentConfirmed(e.target.value === 'yes')}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                        >
                          <option value="yes">약속 확정됨</option>
                          <option value="no">미확정 / 재연락 필요</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          약속 일시
                        </label>
                        <input
                          type="text"
                          value={appointmentDateTime}
                          onChange={(e) => setAppointmentDateTime(e.target.value)}
                          placeholder="2026-12-01 15:30"
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-nums"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        약속 장소 (필수)
                      </label>
                      <input
                        type="text"
                        value={meetingLocation}
                        onChange={(e) => setMeetingLocation(e.target.value)}
                        placeholder="예: 101동 1층 공동현관 로비 앞 / 단지 통합관리사무소 데스크"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        required
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          출입·열쇠 인계 안내
                        </label>
                        <input
                          type="text"
                          value={accessInstructions}
                          onChange={(e) => setAccessInstructions(e.target.value)}
                          placeholder="예: 카드키 수령 및 방문증 발급"
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          사전 협의 메모
                        </label>
                        <input
                          type="text"
                          value={contactMemo}
                          onChange={(e) => setContactMemo(e.target.value)}
                          placeholder="특이 요청사항 메모"
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      3자 연락 및 약속 장소 저장
                    </button>
                  </form>
                )}

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h4 className="text-sm font-bold text-slate-900 mb-3">
                    저장된 사전 3자 연락·약속 이력 ({activeReport.thirdPartyContacts.length}건)
                  </h4>
                  {activeReport.thirdPartyContacts.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      아직 기록된 사전 3자 연락이 없습니다. 위 양식으로 세입자/공인중개사/관리사무소/청소·수리업체 연락 내역을 등록하세요.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {activeReport.thirdPartyContacts.map((c) => (
                        <div key={c.id} className="py-3.5 flex items-start justify-between gap-3">
                          <div className="space-y-1 text-xs">
                            <p className="font-bold text-slate-900">
                              [{c.partyType}] {c.contactName} ({c.contactPhone || '연락처 없음'}) ·{' '}
                              <span className="font-normal text-slate-500">{c.contactMethod}</span>
                            </p>
                            <p className="text-slate-700">
                              약속: {c.appointmentConfirmed ? `확정 (${c.appointmentDateTime})` : '미확정'} ·{' '}
                              <span className="font-semibold text-slate-900">
                                장소: {c.meetingLocation}
                              </span>
                            </p>
                            {(c.accessInstructions || c.memo) && (
                              <p className="text-slate-500">
                                {c.accessInstructions} {c.memo ? `· ${c.memo}` : ''}
                              </p>
                            )}
                          </div>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleDeleteContact(c.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md"
                              title="기록 삭제"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: Photo + Video + Text Field Capture */}
            {sectionTab === 'media' && (
              <div className="space-y-5">
                {canEdit && (
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                    <h4 className="text-sm font-bold text-slate-900">
                      현장 방문 중 사진 촬영 · 영상 녹화 · 텍스트 기록 저장
                    </h4>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          점검 구역
                        </label>
                        <select
                          value={mediaZone}
                          onChange={(e) => setMediaZone(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                        >
                          {ZONES.map((z) => (
                            <option key={z} value={z}>
                              {z}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          미디어 유형
                        </label>
                        <select
                          value={mediaMode}
                          onChange={(e) => setMediaMode(e.target.value as any)}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
                        >
                          <option value="photo">현장 촬영 사진</option>
                          <option value="video">현장 녹화 영상</option>
                          <option value="smart_glasses_video">스마트안경 1인칭 영상</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          기록 제목
                        </label>
                        <input
                          type="text"
                          value={mediaTitle}
                          onChange={(e) => setMediaTitle(e.target.value)}
                          placeholder="예: 싱크대 하부 배관 상태"
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        현장 상태 텍스트 메모
                      </label>
                      <textarea
                        rows={2}
                        value={mediaNote}
                        onChange={(e) => setMediaNote(e.target.value)}
                        placeholder="발견된 상태, 수치, 이상 유무 및 특이사항을 상세히 기록하세요."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>

                    {cameraActive && (
                      <div className="rounded-lg overflow-hidden bg-slate-950 border border-slate-300">
                        <video ref={videoRef} muted playsInline className="w-full max-h-64 object-cover" />
                        <div className="p-3 bg-slate-900 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs text-slate-300 font-mono-nums">
                            {recordingVideo ? `녹화 중 · ${recordSeconds}s` : '실시간 카메라 프리뷰'}
                          </span>
                          <div className="flex items-center gap-2">
                            {!recordingVideo ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={capturePhotoFromCamera}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-900 bg-white rounded-md"
                                >
                                  <Camera className="w-3.5 h-3.5" />
                                  사진 촬영 저장
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={startVideoRecording}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 rounded-md"
                                >
                                  <Video className="w-3.5 h-3.5" />
                                  영상 녹화 시작
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={stopVideoRecording}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 rounded-md"
                              >
                                <Square className="w-3.5 h-3.5" />
                                녹화 종료 및 저장
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={stopCameraStream}
                              className="px-3 py-1.5 text-xs text-slate-300 hover:text-white"
                            >
                              닫기
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2.5">
                      {!cameraActive && (
                        <button
                          type="button"
                          onClick={() => startCamera(true)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          카메라 열기 (사진·영상 촬영)
                        </button>
                      )}
                      <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        사진/영상 파일 업로드
                        <input
                          type="file"
                          accept="image/*,video/*"
                          capture="environment"
                          onChange={handleFileUpload}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                )}

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h4 className="text-sm font-bold text-slate-900 mb-3">
                    저장된 현장 미디어 및 텍스트 기록 ({activeReport.mediaRecords.length}건)
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {activeReport.mediaRecords.map((m) => (
                      <div key={m.id} className="rounded-lg border border-slate-200 overflow-hidden">
                        {m.type === 'photo' ? (
                          <img
                            src={m.url}
                            alt={m.title}
                            referrerPolicy="no-referrer"
                            className="w-full aspect-[4/3] object-cover bg-slate-100"
                          />
                        ) : m.url.startsWith('/uploads/') ? (
                          <video src={m.url} controls className="w-full aspect-[4/3] bg-slate-900" />
                        ) : (
                          <div className="w-full aspect-[4/3] bg-slate-900 text-slate-100 p-4 flex flex-col justify-between">
                            <span className="text-[11px] text-slate-400">
                              {m.type === 'smart_glasses_video' ? '스마트안경 1인칭 영상' : '현장 녹화 영상'}
                            </span>
                            <p className="text-xs font-semibold">{m.title}</p>
                            <span className="text-[11px] text-slate-400 font-mono-nums">
                              {m.durationSec ? `${m.durationSec}초` : '저장됨'}
                            </span>
                          </div>
                        )}
                        <div className="p-3 text-xs space-y-2">
                          {editingMediaId === m.id ? (
                            <div className="space-y-2">
                              <select
                                value={editMediaZone}
                                onChange={(e) => setEditMediaZone(e.target.value)}
                                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                              >
                                {[...new Set([editMediaZone, ...ZONES])].map((z) => (
                                  <option key={z} value={z}>
                                    {z}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                value={editMediaTitle}
                                onChange={(e) => setEditMediaTitle(e.target.value)}
                                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
                              />
                              <textarea
                                rows={2}
                                value={editMediaNote}
                                onChange={(e) => setEditMediaNote(e.target.value)}
                                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
                              />
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingMediaId(null)}
                                  className="px-2.5 py-1 text-[11px] text-slate-600 border border-slate-300 rounded-md"
                                >
                                  취소
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleSaveMediaEdit(m.id)}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-slate-900 rounded-md"
                                >
                                  수정 저장
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <p className="font-semibold text-slate-900">
                                {m.zone} · {m.title}
                              </p>
                              <p className="text-slate-600">{m.note}</p>
                              {canEdit && (
                                <div className="flex items-center justify-end gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingMediaId(m.id);
                                      setEditMediaZone(m.zone);
                                      setEditMediaTitle(m.title);
                                      setEditMediaNote(m.note);
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    메모 수정
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleDeleteMedia(m.id)}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-rose-700 border border-rose-200 rounded-md hover:bg-rose-50"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    삭제
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: 6-Service Detailed Inspection Report Builder */}
            {sectionTab === 'report' && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    {activeReport.serviceTitle} 상세 점검보고서{' '}
                    {activeReport.status === 'revision_requested' ? '수정 보완' : '작성'}
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    현장 기록을 토대로 항목별 상태와 서비스 특화 수치를 입력·보완한 뒤 웹앱관리자에게 제출하세요.
                  </p>
                </div>

                {/* Editable Property Address & Unit */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-200 pt-4">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      점검 대상 주소
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={activeReport.propertyAddress}
                      onChange={(e) =>
                        onReportUpdated({ ...activeReport, propertyAddress: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      동·호수
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={activeReport.unitNumber}
                      onChange={(e) =>
                        onReportUpdated({ ...activeReport, unitNumber: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                {serviceDef && (
                  <div className="space-y-3 border-t border-slate-200 pt-4">
                    <p className="text-xs font-bold text-slate-900">{serviceDef.extraFieldsLabel}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {serviceDef.extraFieldKeys.map((fk) => (
                        <div key={fk.key}>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            {fk.label}
                          </label>
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={activeReport.serviceSpecificData[fk.key] || ''}
                            onChange={(e) =>
                              onReportUpdated({
                                ...activeReport,
                                serviceSpecificData: {
                                  ...activeReport.serviceSpecificData,
                                  [fk.key]: e.target.value,
                                },
                              })
                            }
                            placeholder={fk.placeholder}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-3 border-t border-slate-200 pt-4">
                  <p className="text-xs font-bold text-slate-900">체크리스트 점검 항목</p>
                  <div className="space-y-2.5">
                    {activeReport.checklist.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg border border-slate-200 p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs">
                            <span className="font-semibold text-slate-900">{item.zone}</span>
                            <span className="mx-1.5 text-slate-300">·</span>
                            <span className="text-slate-600">{item.itemLabel}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <select
                              disabled={!canEdit}
                              value={item.status}
                              onChange={(e) => {
                                const val = e.target.value as ChecklistItem['status'];
                                handleChecklistChange(item.id, {
                                  status: val,
                                  statusText:
                                    val === 'ok'
                                      ? '특이사항 없음'
                                      : val === 'attention'
                                        ? '확인 필요'
                                        : '긴급 보수 필요',
                                });
                              }}
                              className="rounded-md border border-slate-300 px-2.5 py-1 text-xs bg-white"
                            >
                              <option value="ok">특이사항 없음</option>
                              <option value="attention">확인 필요</option>
                              <option value="urgent">긴급 보수 필요</option>
                            </select>
                            {canEdit && activeReport.checklist.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleDeleteChecklistItem(item.id)}
                                className="p-1 text-slate-400 hover:text-rose-600"
                                title="항목 삭제"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={item.inspectorNote}
                          onChange={(e) =>
                            handleChecklistChange(item.id, { inspectorNote: e.target.value })
                          }
                          placeholder="현장 확인 세부 메모 입력"
                          className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
                        />
                      </div>
                    ))}
                  </div>

                  {canEdit && (
                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input
                        type="text"
                        value={newCheckZone}
                        onChange={(e) => setNewCheckZone(e.target.value)}
                        placeholder="추가 구역명 (예: 발코니 배수)"
                        className="sm:w-44 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={newCheckLabel}
                        onChange={(e) => setNewCheckLabel(e.target.value)}
                        placeholder="추가 점검 내용 입력"
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleAddChecklistItem}
                        className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-800 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        점검 항목 추가
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-3 border-t border-slate-200 pt-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-900 mb-1">
                      종합 점검 소견
                    </label>
                    <textarea
                      rows={3}
                      disabled={!canEdit}
                      value={activeReport.overallSummary}
                      onChange={(e) =>
                        onReportUpdated({ ...activeReport, overallSummary: e.target.value })
                      }
                      placeholder="현장 점검 전체 종합 소견을 작성하세요."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-900 mb-1">
                      권장 후속 조치
                    </label>
                    <textarea
                      rows={2}
                      disabled={!canEdit}
                      value={activeReport.recommendedActions}
                      onChange={(e) =>
                        onReportUpdated({ ...activeReport, recommendedActions: e.target.value })
                      }
                      placeholder="보수·청소·재방문 등 후속 권장 사항을 작성하세요."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>

                  {canEdit && (
                    <div>
                      <label className="block text-xs font-bold text-slate-900 mb-1">
                        {activeReport.status === 'revision_requested'
                          ? '관리자 보완 요청에 대한 조치 내역 (재제출 전달 메모)'
                          : '웹앱관리자 제출 전달 메모 (선택)'}
                      </label>
                      <input
                        type="text"
                        value={revisionNote}
                        onChange={(e) => setRevisionNote(e.target.value)}
                        placeholder={
                          activeReport.status === 'revision_requested'
                            ? '예: 싱크대 하부 근접 사진 추가 및 배관 결로/누수 원인 소견 보완 완료했습니다.'
                            : '검토 요청 전달 메모를 입력하세요.'
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                  )}
                </div>

                {canEdit && (
                  <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleSaveReportDraft}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-800 border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      수정 내용 임시 저장
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleSubmitToManager}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {activeReport.status === 'revision_requested'
                        ? '수정 보완 완료 → 웹앱관리자 재제출'
                        : '제출 및 웹앱관리자 미리보기 공유'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
