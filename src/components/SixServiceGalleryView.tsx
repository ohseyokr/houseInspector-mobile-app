import React, { useState } from 'react';
import { Download, Eye, Lock, Pencil } from 'lucide-react';
import type { InspectionReport, UserAccount } from '../types/inspection';
import { OHSEYOKR_SERVICES, REPORT_STATUS_META } from '../types/inspection';
import { downloadReportPdf } from '../services/apiClient';

interface SixServiceGalleryViewProps {
  reports: InspectionReport[];
  currentUser: UserAccount;
  onOpenPreview: (report: InspectionReport) => void;
  onEditInWorkspace: (report: InspectionReport) => void;
}

type FilterTab =
  | 'all'
  | 'examples'
  | 'revision_requested'
  | 'pending_manager'
  | 'pending_client'
  | 'approved';

export const SixServiceGalleryView: React.FC<SixServiceGalleryViewProps> = ({
  reports,
  currentUser,
  onOpenPreview,
  onEditInWorkspace,
}) => {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const revisionCount = reports.filter((r) => r.status === 'revision_requested').length;

  const filtered = reports.filter((r) => {
    if (filter === 'examples') return r.isExample;
    if (filter === 'revision_requested') return r.status === 'revision_requested';
    if (filter === 'pending_manager') return r.status === 'pending_manager';
    if (filter === 'pending_client') return r.status === 'pending_client';
    if (filter === 'approved') return r.status === 'approved';
    return true;
  });

  const handleDownload = async (report: InspectionReport) => {
    setDownloadingId(report.id);
    setError(null);
    try {
      await downloadReportPdf(report.id, report.reportCode);
    } catch (err: any) {
      setError(err?.message || 'PDF 다운로드 실패');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            6개 서비스 상세 점검보고서 예제 및 웹앱 승인 대기함
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Ohseyokr 6개 서비스(일반 상태·공실 관리·입퇴실·현장 감독·긴급 확인·정기 촬영)의 상세 보고서 미리보기 리뷰와 관리자/의뢰인 승인 후 최종 PDF 다운로드를 확인하세요.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
          {(
            [
              ['all', `전체 (${reports.length})`],
              ['examples', '6개 서비스 예제'],
              ['revision_requested', `보완 요청됨 (${revisionCount})`],
              ['pending_manager', '관리자 리뷰 대기'],
              ['pending_client', '의뢰인 리뷰 대기'],
              ['approved', '최종 승인·PDF'],
            ] as [FilterTab, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : key === 'revision_requested' && revisionCount > 0
                    ? 'text-rose-700 hover:text-rose-900'
                    : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* 6 Services Reference Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {filtered.map((report) => {
          const serviceDef = OHSEYOKR_SERVICES.find((s) => s.id === report.serviceId);
          const statusMeta = REPORT_STATUS_META[report.status];
          const firstPhoto = report.mediaRecords.find((m) => m.type === 'photo');
          const unlocked = report.status === 'approved';
          const canEditReport =
            (currentUser.role === 'inspector' || currentUser.role === 'admin') &&
            (report.status === 'revision_requested' || report.status === 'draft');
          const revisionComment =
            report.status === 'revision_requested'
              ? report.clientReview?.decision === 'revision_requested'
                ? report.clientReview.comment
                : report.managerReview?.comment
              : undefined;

          return (
            <div
              key={report.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="aspect-[4/3] bg-slate-100 overflow-hidden relative">
                  {firstPhoto ? (
                    <img
                      src={firstPhoto.url}
                      alt={report.serviceTitle}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">
                      현장 사진 기록 없음
                    </div>
                  )}
                </div>

                <div className="p-5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-mono-nums">{report.reportCode}</span>
                    <span
                      className={`font-semibold ${
                        report.status === 'approved'
                          ? 'text-emerald-700'
                          : report.status === 'pending_client'
                            ? 'text-blue-700'
                            : report.status === 'pending_manager'
                              ? 'text-amber-700'
                              : report.status === 'revision_requested'
                                ? 'text-rose-700'
                                : 'text-slate-600'
                      }`}
                    >
                      {statusMeta.shortLabel}
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-slate-900">{report.serviceTitle}</h3>
                  <p className="text-xs text-slate-600">
                    {report.propertyAddress} {report.unitNumber}
                  </p>
                  <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                    {report.overallSummary || serviceDef?.shortDesc}
                  </p>

                  {revisionComment && (
                    <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-800 line-clamp-2 leading-relaxed">
                      보완 요청: {revisionComment}
                    </p>
                  )}

                  <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex flex-wrap items-center gap-2 font-mono-nums">
                    <span>3자 약속 {report.thirdPartyContacts.length}건</span>
                    <span>·</span>
                    <span>사진/영상 {report.mediaRecords.length}건</span>
                    <span>·</span>
                    <span>점검항목 {report.checklist.length}건</span>
                  </div>
                </div>
              </div>

              <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpenPreview(report)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" />
                  미리보기 리뷰
                </button>

                {unlocked ? (
                  <button
                    type="button"
                    disabled={downloadingId === report.id}
                    onClick={() => handleDownload(report)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {downloadingId === report.id ? '생성 중...' : 'PDF 내려받기'}
                  </button>
                ) : canEditReport ? (
                  <button
                    type="button"
                    onClick={() => onEditInWorkspace(report)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white rounded-lg whitespace-nowrap shrink-0 ${
                      report.status === 'revision_requested'
                        ? 'bg-rose-700 hover:bg-rose-800'
                        : 'bg-slate-900 hover:bg-slate-800'
                    }`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    {report.status === 'revision_requested' ? '수정 보완하기' : '현장 편집'}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                    <Lock className="w-3 h-3" />
                    승인 대기 중
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

