import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Lock,
  Mail,
  Pencil,
  RotateCcw,
  Video,
  X,
} from 'lucide-react';
import type { InspectionReport, UserAccount } from '../types/inspection';
import { OHSEYOKR_SERVICES, REPORT_STATUS_META } from '../types/inspection';
import {
  downloadReportPdf,
  reviewReportAsClient,
  reviewReportAsManager,
  submitReportForManagerReview,
} from '../services/apiClient';
import {
  sendLiveGmailMessage,
  type GoogleSessionState,
} from '../services/googleWorkspaceClient';
import { ConfirmActionModal } from './ConfirmActionModal';

interface ReportPreviewModalProps {
  report: InspectionReport | null;
  currentUser: UserAccount;
  googleSession: GoogleSessionState;
  onClose: () => void;
  onUpdated: (updated: InspectionReport) => void;
  onEditInWorkspace?: (report: InspectionReport) => void;
}

export const ReportPreviewModal: React.FC<ReportPreviewModalProps> = ({
  report,
  currentUser,
  googleSession,
  onClose,
  onUpdated,
  onEditInWorkspace,
}) => {
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [confirmEmailOpen, setConfirmEmailOpen] = useState(false);

  if (!report) return null;

  const statusMeta = REPORT_STATUS_META[report.status];
  const serviceDef = OHSEYOKR_SERVICES.find((s) => s.id === report.serviceId);
  const canSubmit =
    (currentUser.role === 'inspector' || currentUser.role === 'admin') &&
    (report.status === 'draft' || report.status === 'revision_requested');
  const canManagerApprove =
    currentUser.role === 'admin' && report.status === 'pending_manager';
  const canClientApprove =
    (currentUser.role === 'client' || currentUser.role === 'admin') &&
    report.status === 'pending_client';
  const isPdfUnlocked = report.status === 'approved';
  const activeRevisionReview =
    report.status === 'revision_requested'
      ? report.clientReview?.decision === 'revision_requested'
        ? report.clientReview
        : report.managerReview?.decision === 'revision_requested'
          ? report.managerReview
          : null
      : null;

  const handleAction = async (
    fn: () => Promise<{ report: InspectionReport }>,
    successMsg: string
  ) => {
    setBusy(true);
    setError(null);
    setInfoMsg(null);
    try {
      const res = await fn();
      onUpdated(res.report);
      setComment('');
      setInfoMsg(successMsg);
    } catch (err: any) {
      setError(err?.message || '처리 중 오류가 발생했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPdf = async () => {
    setBusy(true);
    setError(null);
    try {
      await downloadReportPdf(report.id, report.reportCode);
    } catch (err: any) {
      setError(err?.message || 'PDF 다운로드 실패');
    } finally {
      setBusy(false);
    }
  };

  const handleSendGmailShare = async () => {
    if (!googleSession.accessToken) return;
    setBusy(true);
    setError(null);
    try {
      await sendLiveGmailMessage(googleSession.accessToken, {
        to: `${report.clientGmail}, ${report.managerGmail}`,
        subject: `[Ohseyokr 점검보고서 승인완료] ${report.serviceTitle} (${report.reportCode})`,
        bodyText: [
          `안녕하세요, 유한회사 에어하이진 Ohseyokr 입니다.`,
          ``,
          `아래 주택 점검 보고서가 웹앱관리자 및 의뢰인 최종 승인을 완료했습니다.`,
          `- 문서번호: ${report.reportCode}`,
          `- 서비스: ${report.serviceTitle}`,
          `- 대상 주택: ${report.propertyAddress} ${report.unitNumber}`,
          `- 종합 소견: ${report.overallSummary}`,
          `- 권장 조치: ${report.recommendedActions}`,
          ``,
          `웹앱에서 최종 PDF 문서를 내려받으실 수 있습니다.`,
        ].join('\n'),
      });
      setConfirmEmailOpen(false);
      setInfoMsg(`${report.clientGmail} 및 ${report.managerGmail} 앞으로 보고서 요약 메일을 발송했습니다.`);
    } catch (err: any) {
      setError(err?.message || 'Gmail 발송 실패');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs overflow-y-auto p-4 sm:p-8">
      <div className="mx-auto max-w-4xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden">
        {/* Sticky Top Preview Bar */}
        <div className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-mono-nums font-medium text-slate-700">{report.reportCode}</span>
              <span>·</span>
              <span>웹앱 보고서 미리보기 리뷰</span>
              <span>·</span>
              <span
                className={
                  report.status === 'approved'
                    ? 'font-semibold text-emerald-700'
                    : report.status === 'pending_client'
                      ? 'font-semibold text-blue-700'
                      : report.status === 'pending_manager'
                        ? 'font-semibold text-amber-700'
                        : report.status === 'revision_requested'
                          ? 'font-semibold text-rose-700'
                          : 'font-semibold text-slate-700'
                }
              >
                {statusMeta.label}
              </span>
            </div>
            <h2 className="mt-0.5 text-base font-bold text-slate-900 truncate">
              {report.serviceTitle} — {report.propertyAddress} {report.unitNumber}
            </h2>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isPdfUnlocked ? (
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                최종 PDF 내려받기
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-500 bg-slate-100 rounded-lg whitespace-nowrap shrink-0">
                <Lock className="w-3.5 h-3.5" />
                최종 승인 후 PDF 발급
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              aria-label="미리보기 닫기"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Report Paper Content */}
        <div className="p-6 sm:p-8 space-y-8 bg-slate-50">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
              {error}
            </div>
          )}
          {infoMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
              {infoMsg}
            </div>
          )}

          {report.status === 'revision_requested' && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-bold text-rose-900">
                  <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                  <span>
                    {activeRevisionReview
                      ? `${activeRevisionReview.actorName} (${activeRevisionReview.actorGmail}) 보완 요청`
                      : '수정·보완 요청이 접수되었습니다'}
                  </span>
                  {activeRevisionReview && (
                    <span className="font-mono-nums font-normal text-rose-700">
                      · {activeRevisionReview.timestamp.slice(0, 16).replace('T', ' ')}
                    </span>
                  )}
                </div>
                <p className="text-xs text-rose-800 leading-relaxed">
                  {activeRevisionReview?.comment ||
                    '요청된 보완 사항을 현장 워크스페이스에서 수정한 뒤 재제출해 주세요.'}
                </p>
              </div>
              {canSubmit && onEditInWorkspace && (
                <button
                  type="button"
                  onClick={() => onEditInWorkspace(report)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-700 rounded-lg hover:bg-rose-800 whitespace-nowrap shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  현장 워크스페이스에서 수정 보완하기
                </button>
              )}
            </div>
          )}

          {/* Approval Stepper */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-xs font-semibold text-slate-700 mb-3">
              2단계 웹앱 리뷰 및 최종 PDF 승인 진행 상태
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="rounded-lg border border-slate-200 p-3.5 bg-slate-50">
                <p className="font-semibold text-slate-900">1단계 · 인스펙터 작성·제출</p>
                <p className="mt-1 text-slate-600">
                  {report.inspectorName} ({report.inspectorGmail})
                </p>
                <p className="mt-1 font-mono-nums text-[11px] text-slate-500">
                  {report.submittedToManagerAt
                    ? `제출: ${report.submittedToManagerAt.slice(0, 16).replace('T', ' ')}`
                    : '미제출'}
                </p>
              </div>
              <div
                className={`rounded-lg border p-3.5 ${
                  report.managerReview?.decision === 'approved'
                    ? 'border-emerald-200 bg-emerald-50/60'
                    : report.managerReview?.decision === 'revision_requested'
                      ? 'border-rose-200 bg-rose-50/70'
                      : 'border-slate-200 bg-white'
                }`}
              >
                <p className="font-semibold text-slate-900">2단계 · 웹앱관리자 리뷰·승인</p>
                <p className="mt-1 text-slate-600">
                  {report.managerName} ({report.managerGmail})
                </p>
                <p className="mt-1 font-mono-nums text-[11px] text-slate-500">
                  {report.managerReview
                    ? `${report.managerReview.decision === 'approved' ? '승인 완료' : '보완 요청'} · ${report.managerReview.timestamp.slice(0, 16).replace('T', ' ')}`
                    : '관리자 리뷰 대기'}
                </p>
              </div>
              <div
                className={`rounded-lg border p-3.5 ${
                  report.clientReview?.decision === 'approved'
                    ? 'border-emerald-200 bg-emerald-50/60'
                    : report.clientReview?.decision === 'revision_requested'
                      ? 'border-rose-200 bg-rose-50/70'
                      : 'border-slate-200 bg-white'
                }`}
              >
                <p className="font-semibold text-slate-900">3단계 · 의뢰인 리뷰·최종 승인</p>
                <p className="mt-1 text-slate-600">
                  {report.clientName} ({report.clientGmail})
                </p>
                <p className="mt-1 font-mono-nums text-[11px] text-slate-500">
                  {report.clientReview
                    ? `${report.clientReview.decision === 'approved' ? '최종 승인 완료' : '보완 요청'} · ${report.clientReview.timestamp.slice(0, 16).replace('T', ' ')}`
                    : '의뢰인 리뷰 대기'}
                </p>
              </div>
            </div>
          </div>

          {/* A4 Sheet Body */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-7">
            <div className="border-b border-slate-200 pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  OHSEYOKR · 유한회사 에어하이진 공식 점검 보고서
                </p>
                <h1 className="mt-1 text-2xl font-bold text-slate-900">{report.serviceTitle}</h1>
                <p className="mt-1 text-sm text-slate-600">
                  {report.propertyAddress} ({report.propertyType} · {report.unitNumber})
                </p>
              </div>
              <div className="text-xs text-slate-600 space-y-0.5 sm:text-right font-mono-nums">
                <p>문서번호: {report.reportCode}</p>
                <p>방문일시: {report.scheduledDate}</p>
              </div>
            </div>

            {/* Participants & Google Meet */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="space-y-1.5">
                <p className="font-semibold text-slate-900">참여 계정 및 Gmail 정보</p>
                <p className="text-slate-600">
                  의뢰인: {report.clientName} · <span className="font-mono-nums">{report.clientGmail}</span>
                </p>
                <p className="text-slate-600">
                  인스펙터: {report.inspectorName} · <span className="font-mono-nums">{report.inspectorGmail}</span>
                </p>
                <p className="text-slate-600">
                  관리자: {report.managerName} · <span className="font-mono-nums">{report.managerGmail}</span>
                </p>
              </div>
              <div className="space-y-1.5">
                <p className="font-semibold text-slate-900">연동된 Google Meet 화상 상담</p>
                <p className="text-slate-600">
                  {report.linkedMeetSummary || '사전 Google Meet 화상 상담 내역 없음'}
                </p>
                {report.linkedMeetUri && (
                  <a
                    href={report.linkedMeetUri}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-slate-900 font-medium hover:underline"
                  >
                    <Video className="w-3.5 h-3.5" />
                    {report.linkedMeetUri}
                  </a>
                )}
              </div>
            </div>

            {/* Pre-visit 3rd party contacts */}
            <div>
              <h4 className="text-sm font-bold text-slate-900 mb-3">
                방문 전 3자 사전 연락 및 약속 장소 기록 ({report.thirdPartyContacts.length}건)
              </h4>
              {report.thirdPartyContacts.length === 0 ? (
                <p className="text-xs text-slate-500">기록된 사전 3자 연락이 없습니다.</p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold">구분</th>
                        <th className="py-2.5 px-3 font-semibold">상대방·연락처</th>
                        <th className="py-2.5 px-3 font-semibold">약속 여부·일시</th>
                        <th className="py-2.5 px-3 font-semibold">약속 장소</th>
                        <th className="py-2.5 px-3 font-semibold">출입·전달 메모</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {report.thirdPartyContacts.map((c) => (
                        <tr key={c.id}>
                          <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                            {c.partyType}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {c.contactName} ({c.contactPhone})
                          </td>
                          <td className="py-2.5 px-3 font-mono-nums whitespace-nowrap">
                            {c.appointmentConfirmed ? `확정 · ${c.appointmentDateTime}` : '미확정'}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-slate-900">
                            {c.meetingLocation || '-'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            {c.accessInstructions || c.memo || '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Service specific details */}
            {serviceDef && (
              <div>
                <h4 className="text-sm font-bold text-slate-900 mb-3">
                  {serviceDef.extraFieldsLabel}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {serviceDef.extraFieldKeys.map((fk) => (
                    <div key={fk.key} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] font-medium text-slate-500">{fk.label}</p>
                      <p className="mt-1 text-xs font-semibold text-slate-900">
                        {report.serviceSpecificData[fk.key] || '-'}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Checklist */}
            <div>
              <h4 className="text-sm font-bold text-slate-900 mb-3">항목별 현장 점검 결과</h4>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {report.checklist.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-900">{item.zone}</span>
                      <span className="mx-2 text-slate-300">/</span>
                      <span className="text-slate-600">{item.itemLabel}</span>
                      {item.inspectorNote && (
                        <p className="mt-0.5 text-slate-500">{item.inspectorNote}</p>
                      )}
                    </div>
                    <span
                      className={`font-semibold whitespace-nowrap shrink-0 ${
                        item.status === 'ok'
                          ? 'text-emerald-700'
                          : item.status === 'attention'
                            ? 'text-amber-700'
                            : 'text-rose-700'
                      }`}
                    >
                      {item.statusText}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Photos & Videos */}
            <div>
              <h4 className="text-sm font-bold text-slate-900 mb-3">
                현장 촬영 사진 및 녹화 영상 기록 ({report.mediaRecords.length}건)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {report.mediaRecords.map((m) => (
                  <div key={m.id} className="rounded-lg border border-slate-200 overflow-hidden bg-white">
                    {m.type === 'photo' ? (
                      <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                        <img
                          src={m.url}
                          alt={m.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : m.url.startsWith('/uploads/') ? (
                      <div className="aspect-[4/3] bg-slate-900 flex items-center justify-center">
                        <video src={m.url} controls className="w-full h-full object-contain" />
                      </div>
                    ) : (
                      <div className="aspect-[4/3] bg-slate-900 text-slate-100 p-5 flex flex-col justify-between">
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span>{m.type === 'smart_glasses_video' ? '스마트안경 1인칭 영상' : '현장 녹화 영상'}</span>
                          <span className="font-mono-nums">
                            {m.durationSec ? `${Math.floor(m.durationSec / 60)}분 ${m.durationSec % 60}초` : '기록됨'}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center">
                            <Video className="w-5 h-5 text-white" />
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-white">{m.title}</p>
                            <p className="text-xs text-slate-400 mt-0.5">{m.zone}</p>
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-300 font-mono-nums">
                          {m.capturedBy} · {m.capturedAt.slice(0, 16).replace('T', ' ')}
                        </p>
                      </div>
                    )}
                    <div className="p-3.5">
                      <p className="text-xs font-semibold text-slate-900">
                        {m.zone} · {m.title}
                      </p>
                      <p className="mt-1 text-xs text-slate-600 leading-relaxed">{m.note}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Summary & Recommendations */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-4">
                <p className="text-xs font-bold text-slate-900">종합 점검 소견</p>
                <p className="mt-1.5 text-xs text-slate-700 leading-relaxed">
                  {report.overallSummary}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-4">
                <p className="text-xs font-bold text-slate-900">권장 후속 조치</p>
                <p className="mt-1.5 text-xs text-slate-700 leading-relaxed">
                  {report.recommendedActions}
                </p>
              </div>
            </div>

            {report.revisionResponse && (
              <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4">
                <p className="text-xs font-bold text-blue-950">인스펙터 보완·수정 조치 내역</p>
                <p className="mt-1 text-xs text-blue-900 leading-relaxed">
                  {report.revisionResponse}
                </p>
              </div>
            )}

            {report.history.length > 0 && (
              <div className="pt-2 border-t border-slate-200">
                <h4 className="text-xs font-bold text-slate-900 mb-2.5 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                  검수·보완 처리 이력 ({report.history.length}건)
                </h4>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg bg-slate-50/60">
                  {report.history.map((h, idx) => (
                    <div
                      key={`${h.timestamp}_${idx}`}
                      className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`font-semibold ${
                            h.decision === 'approved'
                              ? 'text-emerald-700'
                              : h.decision === 'revision_requested'
                                ? 'text-rose-700'
                                : h.decision === 'resubmitted'
                                  ? 'text-blue-700'
                                  : 'text-slate-900'
                          }`}
                        >
                          {h.decision === 'approved'
                            ? '승인'
                            : h.decision === 'revision_requested'
                              ? '보완 요청'
                              : h.decision === 'resubmitted'
                                ? '보완 후 재제출'
                                : '리뷰 제출'}
                        </span>
                        <span className="text-slate-600">{h.actorName}</span>
                        <span className="text-slate-700">— {h.comment}</span>
                      </div>
                      <span className="font-mono-nums text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                        {h.timestamp.slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Interactive Role Action Footer */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            {(canSubmit || canManagerApprove || canClientApprove) && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  리뷰 / 승인 코멘트 입력
                </label>
                <input
                  type="text"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="검토 의견 또는 보완 요청 사항을 입력하세요."
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-xs"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                {canSubmit && '인스펙터(staff1) 권한으로 웹앱관리자 미리보기 리뷰를 요청할 수 있습니다.'}
                {canManagerApprove && '웹앱관리자(manager1) 권한으로 1차 리뷰를 승인하거나 보완을 요청하세요.'}
                {canClientApprove && '의뢰인(user1) 권한으로 최종 승인하면 즉시 PDF 문서 다운로드가 열립니다.'}
                {isPdfUnlocked && '관리자 및 의뢰인 최종 승인이 완료되어 공식 PDF 문서를 내려받을 수 있습니다.'}
                {!canSubmit && !canManagerApprove && !canClientApprove && !isPdfUnlocked && (
                  <span>
                    현재 상태({statusMeta.shortLabel})에서는 해당 역할 계정({report.status === 'pending_manager' ? 'manager1' : report.status === 'pending_client' ? 'user1' : 'staff1'})으로 전환해 승인을 진행할 수 있습니다.
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {canSubmit && onEditInWorkspace && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onEditInWorkspace(report)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    현장 워크스페이스에서 수정 보완
                  </button>
                )}

                {canSubmit && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      handleAction(
                        () =>
                          submitReportForManagerReview(
                            report.id,
                            comment ||
                              (report.status === 'revision_requested'
                                ? '보완 요청 사항 반영 후 웹앱관리자 리뷰 재제출'
                                : '현장 보고서 리뷰 제출')
                          ),
                        report.status === 'revision_requested'
                          ? '수정·보완된 보고서가 웹앱관리자(manager1)에게 재제출되었습니다.'
                          : '웹앱관리자(manager1)에게 미리보기 리뷰가 자동 공유되었습니다.'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {report.status === 'revision_requested'
                      ? '웹앱관리자 리뷰 재제출'
                      : '웹앱관리자 리뷰 제출'}
                  </button>
                )}

                {canManagerApprove && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleAction(
                          () => reviewReportAsManager(report.id, 'revision_requested', comment || '보완 요청'),
                          '인스펙터에게 보완 요청이 전달되었습니다.'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-rose-700 border border-rose-300 rounded-lg hover:bg-rose-50 whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      보완 요청
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleAction(
                          () =>
                            reviewReportAsManager(
                              report.id,
                              'approved',
                              comment || '웹앱관리자 검수 완료 — 의뢰인 최종 검토로 공유합니다.'
                            ),
                          '웹앱관리자 1차 승인이 완료되어 의뢰인(user1)에게 공유되었습니다.'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      관리자 승인 (의뢰인 공유)
                    </button>
                  </>
                )}

                {canClientApprove && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleAction(
                          () => reviewReportAsClient(report.id, 'revision_requested', comment || '추가 확인 요청'),
                          '추가 확인 요청이 등록되었습니다.'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-rose-700 border border-rose-300 rounded-lg hover:bg-rose-50 whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      보완 요청
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleAction(
                          () =>
                            reviewReportAsClient(
                              report.id,
                              'approved',
                              comment || '의뢰인 웹앱 리뷰 확인 및 최종 승인 완료'
                            ),
                          '의뢰인 최종 승인이 완료되었습니다. 이제 최종 PDF 문서를 내려받을 수 있습니다.'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      의뢰인 최종 승인 (PDF 허용)
                    </button>
                  </>
                )}

                {isPdfUnlocked && googleSession.accessToken && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmEmailOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    Gmail로 승인 알림 발송
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <ConfirmActionModal
        open={confirmEmailOpen}
        title="승인 완료 보고서 안내를 Gmail로 발송할까요?"
        description="연결된 Gmail 계정을 통해 의뢰인과 관리자에게 최종 승인 요약 메일을 발송합니다."
        details={[
          `수신자: ${report.clientGmail}, ${report.managerGmail}`,
          `보고서: ${report.reportCode} (${report.serviceTitle})`,
        ]}
        confirmLabel="Gmail 발송 확인"
        busy={busy}
        onCancel={() => setConfirmEmailOpen(false)}
        onConfirm={handleSendGmailShare}
      />
    </div>
  );
};
