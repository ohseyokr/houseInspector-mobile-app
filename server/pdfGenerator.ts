import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import type { InspectionReport } from '../src/types/inspection.js';
import { OHSEYOKR_SERVICES } from '../src/types/inspection.js';

function resolveLocalMediaPath(url: string): string | null {
  if (!url) return null;
  if (url.startsWith('/src/assets/images/')) {
    const candidate = path.resolve(process.cwd(), url.slice(1));
    if (fs.existsSync(candidate)) return candidate;
    const distCandidate = path.resolve(process.cwd(), 'dist', url.slice(1));
    if (fs.existsSync(distCandidate)) return distCandidate;
  }
  if (url.startsWith('/uploads/')) {
    const candidate = path.resolve(process.cwd(), url.slice(1));
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

export function streamInspectionReportPdf(
  report: InspectionReport,
  res: {
    setHeader: (name: string, value: string) => void;
    status: (code: number) => any;
  } & NodeJS.WritableStream
) {
  const regularFont = path.resolve(process.cwd(), 'assets/fonts/NanumGothic-Regular.ttf');
  const boldFont = path.resolve(process.cwd(), 'assets/fonts/NanumGothic-Bold.ttf');

  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 44, bottom: 44, left: 44, right: 44 },
    info: {
      Title: `Ohseyokr 점검보고서 - ${report.reportCode}`,
      Author: '유한회사 에어하이진 (Ohseyokr)',
      Subject: report.serviceTitle,
    },
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="Ohseyokr_${report.reportCode}.pdf"`
  );

  doc.pipe(res);

  if (fs.existsSync(regularFont)) {
    doc.registerFont('Nanum', regularFont);
    doc.font('Nanum');
  }
  if (fs.existsSync(boldFont)) {
    doc.registerFont('NanumBold', boldFont);
  }

  const useBold = () => {
    if (fs.existsSync(boldFont)) doc.font('NanumBold');
  };
  const useRegular = () => {
    if (fs.existsSync(regularFont)) doc.font('Nanum');
  };

  const pageWidth = doc.page.width - 88;
  const serviceDef = OHSEYOKR_SERVICES.find((s) => s.id === report.serviceId);

  const ensureSpace = (needed: number) => {
    if (doc.y + needed > doc.page.height - 54) {
      doc.addPage();
    }
  };

  const sectionHeader = (title: string) => {
    ensureSpace(44);
    doc.moveDown(0.5);
    useBold();
    doc.fontSize(11).fillColor('#0F172A').text(title);
    const lineY = doc.y + 3;
    doc
      .strokeColor('#CBD5E1')
      .lineWidth(0.8)
      .moveTo(44, lineY)
      .lineTo(44 + pageWidth, lineY)
      .stroke();
    doc.moveDown(0.6);
    useRegular();
  };

  // Top Header Banner
  doc.rect(44, 40, pageWidth, 66).fill('#0F172A');
  useBold();
  doc.fontSize(9).fillColor('#94A3B8').text('OHSEYOKR · 유한회사 에어하이진 공식 점검 리포트', 58, 52);
  doc.fontSize(16).fillColor('#FFFFFF').text(report.serviceTitle, 58, 66);
  useRegular();
  doc
    .fontSize(9)
    .fillColor('#CBD5E1')
    .text(`문서번호: ${report.reportCode}  |  승인상태: 관리자·의뢰인 최종 승인 완료`, 58, 88);

  doc.y = 122;

  // Property & Account Meta Grid
  sectionHeader('1. 점검 대상 주택 및 참여 계정 정보');
  const metaRows: [string, string][] = [
    ['점검 주소 / 호실', `${report.propertyAddress} (${report.propertyType} · ${report.unitNumber})`],
    ['방문 일시 / 예약', `${report.scheduledDate} (현장 기록: ${report.visitedAt.slice(0, 16).replace('T', ' ')})`],
    ['의뢰인 (주택소유주)', `${report.clientName} · Gmail: ${report.clientGmail}`],
    ['하우스인스펙터', `${report.inspectorName} · Gmail: ${report.inspectorGmail}`],
    ['웹앱관리자', `${report.managerName} · Gmail: ${report.managerGmail}`],
    [
      'Google Meet 화상 상담',
      report.linkedMeetSummary
        ? `${report.linkedMeetSummary} (${report.linkedMeetUri || ''})`
        : '연동된 화상 상담 기록 없음',
    ],
  ];

  for (const [k, v] of metaRows) {
    ensureSpace(22);
    const rowY = doc.y;
    useBold();
    doc.fontSize(9).fillColor('#334155').text(k, 44, rowY, { width: 130 });
    useRegular();
    doc.fontSize(9).fillColor('#0F172A').text(v, 180, rowY, { width: pageWidth - 136 });
    doc.moveDown(0.35);
  }

  // Pre-visit 3rd party contacts
  sectionHeader('2. 방문 전 3자 사전 연락 및 약속 장소 기록');
  if (report.thirdPartyContacts.length === 0) {
    doc.fontSize(9).fillColor('#64748B').text('등록된 사전 3자 연락 기록이 없습니다.');
  } else {
    for (const c of report.thirdPartyContacts) {
      ensureSpace(58);
      const boxY = doc.y;
      doc.rect(44, boxY, pageWidth, 48).fillAndStroke('#F8FAFC', '#E2E8F0');
      useBold();
      doc
        .fontSize(9.5)
        .fillColor('#0F172A')
        .text(
          `[${c.partyType}] ${c.contactName} (${c.contactPhone}) · ${c.contactMethod} (${c.contactResult})`,
          54,
          boxY + 7,
          { width: pageWidth - 20 }
        );
      useRegular();
      doc
        .fontSize(8.5)
        .fillColor('#334155')
        .text(
          `약속 여부: ${c.appointmentConfirmed ? `확정 (${c.appointmentDateTime})` : '미확정'}  |  약속 장소: ${c.meetingLocation || '미지정'}`,
          54,
          boxY + 21,
          { width: pageWidth - 20 }
        );
      doc
        .fontSize(8)
        .fillColor('#475569')
        .text(`출입/전달 메모: ${c.accessInstructions || c.memo || '-'}`, 54, boxY + 34, {
          width: pageWidth - 20,
        });
      doc.y = boxY + 54;
    }
  }

  // Service-specific fields
  if (serviceDef && serviceDef.extraFieldKeys.length > 0) {
    sectionHeader(`3. ${serviceDef.extraFieldsLabel}`);
    for (const f of serviceDef.extraFieldKeys) {
      ensureSpace(22);
      const rowY = doc.y;
      useBold();
      doc.fontSize(9).fillColor('#334155').text(f.label, 44, rowY, { width: 155 });
      useRegular();
      doc
        .fontSize(9)
        .fillColor('#0F172A')
        .text(report.serviceSpecificData[f.key] || '-', 205, rowY, { width: pageWidth - 161 });
      doc.moveDown(0.35);
    }
  }

  // Checklist
  sectionHeader('4. 서비스 항목별 상세 점검 결과');
  for (const item of report.checklist) {
    ensureSpace(34);
    const y = doc.y;
    const statusColor =
      item.status === 'ok' ? '#047857' : item.status === 'attention' ? '#B45309' : '#B91C1C';
    useBold();
    doc.fontSize(9).fillColor('#0F172A').text(`• ${item.zone}`, 44, y, { width: 150 });
    doc.fontSize(9).fillColor(statusColor).text(item.statusText, 200, y, { width: 120 });
    useRegular();
    doc
      .fontSize(8.5)
      .fillColor('#334155')
      .text(item.inspectorNote || item.itemLabel, 325, y, { width: pageWidth - 281 });
    doc.moveDown(0.5);
  }

  // Overall Summary & Recommendations
  sectionHeader('5. 종합 소견 및 권장 후속 조치');
  useBold();
  doc.fontSize(9).fillColor('#0F172A').text('종합 점검 소견');
  useRegular();
  doc.fontSize(9).fillColor('#1E293B').text(report.overallSummary || '-', { width: pageWidth });
  doc.moveDown(0.4);
  useBold();
  doc.fontSize(9).fillColor('#0F172A').text('후속 권장 조치');
  useRegular();
  doc.fontSize(9).fillColor('#1E293B').text(report.recommendedActions || '-', { width: pageWidth });

  // Media Evidence (Photos embedded + Video list)
  sectionHeader('6. 현장 촬영 사진 및 녹화 영상 증빙');
  const photos = report.mediaRecords.filter((m) => m.type === 'photo');
  const videos = report.mediaRecords.filter((m) => m.type !== 'photo');

  for (const photo of photos) {
    const imgPath = resolveLocalMediaPath(photo.url);
    ensureSpace(imgPath ? 215 : 44);
    useBold();
    doc.fontSize(9).fillColor('#0F172A').text(`[사진] ${photo.zone} — ${photo.title}`);
    useRegular();
    doc.fontSize(8.5).fillColor('#475569').text(`기록: ${photo.note} (${photo.capturedAt.slice(0, 16).replace('T', ' ')})`);
    if (imgPath) {
      try {
        doc.moveDown(0.3);
        doc.image(imgPath, 44, doc.y, { fit: [280, 165] });
        doc.y += 172;
      } catch {
        doc.fontSize(8).fillColor('#94A3B8').text('(이미지 파일 로드 생략)');
      }
    }
    doc.moveDown(0.4);
  }

  for (const vid of videos) {
    ensureSpace(36);
    useBold();
    doc
      .fontSize(9)
      .fillColor('#0F172A')
      .text(
        `[${vid.type === 'smart_glasses_video' ? '스마트안경 영상' : '현장 녹화 영상'}] ${vid.zone} — ${vid.title}`
      );
    useRegular();
    doc
      .fontSize(8.5)
      .fillColor('#475569')
      .text(
        `길이: ${vid.durationSec ? `${Math.floor(vid.durationSec / 60)}분 ${vid.durationSec % 60}초` : '기록됨'} · ${vid.note}`
      );
    doc.moveDown(0.35);
  }

  // Two-stage approval block
  sectionHeader('7. 웹앱 2단계 리뷰 및 최종 승인 이력');
  const approvals: { role: string; rec?: typeof report.managerReview }[] = [
    { role: '1차 검수·승인 (웹앱관리자)', rec: report.managerReview },
    { role: '2차 최종 승인 (의뢰인/주택소유주)', rec: report.clientReview },
  ];

  for (const ap of approvals) {
    ensureSpace(46);
    const y = doc.y;
    doc.rect(44, y, pageWidth, 40).fillAndStroke('#F0FDF4', '#BBF7D0');
    useBold();
    doc
      .fontSize(9)
      .fillColor('#065F46')
      .text(
        `${ap.role}: ${ap.rec ? `${ap.rec.actorName} (${ap.rec.actorGmail}) · ${ap.rec.timestamp.slice(0, 16).replace('T', ' ')}` : '승인 대기'}`,
        54,
        y + 7,
        { width: pageWidth - 20 }
      );
    useRegular();
    doc
      .fontSize(8.5)
      .fillColor('#047857')
      .text(`승인 의견: ${ap.rec?.comment || '-'}`, 54, y + 22, { width: pageWidth - 20 });
    doc.y = y + 46;
  }

  doc.end();
}
