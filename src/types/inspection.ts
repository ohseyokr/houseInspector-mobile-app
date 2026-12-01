export type UserRole = 'client' | 'inspector' | 'admin';

export type ServiceId =
  | 'general'
  | 'vacancy'
  | 'moveout'
  | 'supervision'
  | 'urgent'
  | 'regular';

export type ReportStatus =
  | 'draft'
  | 'pending_manager'
  | 'revision_requested'
  | 'pending_client'
  | 'approved';

export type ThirdPartyType =
  | '세입자'
  | '공인중개사'
  | '관리사무소'
  | '청소업체'
  | '수리업체';

export type ContactMethod = '전화' | '문자/카카오톡' | '이메일' | '현장방문';

export type AppSource = 'ohseyokr_web' | 'inspector_portal' | 'flutter_android16';

export interface UserAccount {
  uid: string;
  username: 'user1' | 'staff1' | 'manager1' | string;
  role: UserRole;
  roleLabel: string;
  displayName: string;
  boundGmail: string;
  phone: string;
  inspectorCode?: string;
  workDistricts?: string[];
  firebaseUid?: string;
  authProvider?: 'google.com' | 'password' | 'portal';
}

export interface TrafficEventRecord {
  id: string;
  uid: string;
  actorEmail: string;
  eventName: string;
  appSource: AppSource;
  sessionId: string;
  path: string;
  reportId?: string;
  metadataSummary?: string;
  createdAt: string;
}

export interface AiChatRecord {
  id: string;
  uid: string;
  reportId?: string;
  prompt: string;
  response: string;
  model: string;
  appSource: AppSource;
  createdAt: string;
  updatedAt: string;
}

export interface SyncedReportRecord {
  reportId: string;
  reportCode: string;
  serviceId: ServiceId;
  serviceTitle: string;
  status: ReportStatus;
  ownerUid: string;
  inspectorUid: string;
  overallSummary?: string;
  updatedByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface IntegrationConfigSummary {
  firebaseConfig: {
    projectId: string;
    appId: string;
    apiKey: string;
    authDomain: string;
    firestoreDatabaseId: string;
    storageBucket: string;
    messagingSenderId: string;
    oAuthClientId: string;
  };
  allowedOrigins: string[];
  endpoints: {
    firebaseSessionExchange: string;
    aiStreamGateway: string;
    aiGenerateGateway: string;
    trafficEventsIngest: string;
    trafficEventsList: string;
    workspace: string;
  };
  collections: {
    userPublicProfile: string;
    userPrivateInfo: string;
    userAiChats: string;
    trafficEvents: string;
    syncedReports: string;
  };
}

export interface ServiceDefinition {
  id: ServiceId;
  num: string;
  categoryLabel: string;
  title: string;
  shortDesc: string;
  duration: string;
  meta: string;
  defaultCheckpoints: string[];
  deliverables: string[];
  extraFieldsLabel: string;
  extraFieldKeys: { key: string; label: string; placeholder: string }[];
}

export interface MeetEvent {
  id: string;
  eventCode: string;
  reportId?: string;
  serviceId: ServiceId;
  title: string;
  clientName: string;
  clientEmail: string;
  inspectorName: string;
  inspectorEmail: string;
  managerEmail: string;
  propertyAddress: string;
  startTime: string;
  endTime: string;
  meetUri: string;
  calendarEventId?: string;
  source: 'google_calendar' | 'ohseyokr_sync';
  status: 'scheduled' | 'completed' | 'cancelled';
  summaryNote: string;
}

export interface ThirdPartyContactLog {
  id: string;
  partyType: ThirdPartyType;
  contactName: string;
  contactPhone: string;
  contactMethod: ContactMethod;
  contactedAt: string;
  contactResult: '통화완료' | '메시지전달' | '부재중' | '재연락예정';
  appointmentConfirmed: boolean;
  appointmentDateTime: string;
  meetingLocation: string;
  accessInstructions: string;
  memo: string;
}

export interface FieldMediaRecord {
  id: string;
  type: 'photo' | 'video' | 'smart_glasses_video';
  zone: string;
  title: string;
  url: string;
  mimeType: string;
  durationSec?: number;
  capturedAt: string;
  capturedBy: string;
  note: string;
}

export interface ChecklistItem {
  id: string;
  zone: string;
  itemLabel: string;
  status: 'ok' | 'attention' | 'urgent';
  statusText: string;
  inspectorNote: string;
}

export interface ApprovalRecord {
  actorUsername: string;
  actorName: string;
  actorGmail: string;
  decision: 'submitted' | 'resubmitted' | 'approved' | 'revision_requested';
  comment: string;
  timestamp: string;
}

export interface InspectionReport {
  id: string;
  reportCode: string;
  serviceId: ServiceId;
  serviceTitle: string;
  isExample: boolean;
  propertyAddress: string;
  propertyType: '아파트' | '오피스텔';
  unitNumber: string;
  scheduledDate: string;
  visitedAt: string;
  clientUsername: string;
  clientName: string;
  clientGmail: string;
  inspectorUsername: string;
  inspectorName: string;
  inspectorGmail: string;
  managerUsername: string;
  managerName: string;
  managerGmail: string;
  linkedMeetEventId?: string;
  linkedMeetSummary?: string;
  linkedMeetUri?: string;
  thirdPartyContacts: ThirdPartyContactLog[];
  mediaRecords: FieldMediaRecord[];
  checklist: ChecklistItem[];
  serviceSpecificData: Record<string, string>;
  overallSummary: string;
  recommendedActions: string;
  revisionResponse?: string;
  status: ReportStatus;
  submittedToManagerAt?: string;
  managerReview?: ApprovalRecord;
  clientReview?: ApprovalRecord;
  history: ApprovalRecord[];
  updatedAt: string;
}

export const OHSEYOKR_SERVICES: ServiceDefinition[] = [
  {
    id: 'general',
    num: '01 · 상태 점검',
    categoryLabel: '상태 점검',
    title: '일반 상태 점검',
    shortDesc: '주택 기본 7개 구역 상태를 확인하고 사진·스마트안경 영상과 상태 점검표를 전달합니다.',
    duration: '약 40~50분',
    meta: '사진 · 스마트안경 영상 · 7개 구역 상태 점검표',
    defaultCheckpoints: [
      '현관 출입문, 디지털 도어락 작동 및 복도·현관 관리 상태 확인',
      '거실·방 창문 개폐, 창호 밀폐 및 결로·곰팡이 흔적 점검',
      '전기 콘센트·조명 점등 및 분전함 이상 유무 확인',
      '수도 수압, 배수구 흐름 및 욕실·주방 싱크대 하부 누수 점검',
      '벽면·천장 도배 들뜸, 바닥 마루 파손 및 습기 흔적 기록',
    ],
    deliverables: [
      '7개 구역별 상태 점검 결과 리포트 (Gmail·웹앱 전달)',
      '스마트안경 1인칭 현장 동선 영상 공유',
      '특이사항 부위 고해상도 근접 촬영 사진',
    ],
    extraFieldsLabel: '일반 상태 점검 세부 측정값',
    extraFieldKeys: [
      { key: 'indoorTempHumidity', label: '실내 온도 / 습도', placeholder: '예: 21.5°C / 48%' },
      { key: 'doorlockBattery', label: '도어락 작동 및 배터리', placeholder: '예: 정상 작동 (잔량 80%)' },
      { key: 'smartGlassesClipId', label: '스마트안경 영상 파일명', placeholder: '예: SG_20261201_general.mp4' },
    ],
  },
  {
    id: 'vacancy',
    num: '02 · 공실 관리',
    categoryLabel: '공실 점검 관리',
    title: '공실 점검 관리',
    shortDesc: '장기간 비어 있는 호실의 20분 환기·전 구간 배수 통수 및 결로·누수·우편물 상태를 점검합니다.',
    duration: '약 60분 (자연 환기 20분 포함)',
    meta: '환기 20분 · 배수 통수 · 결로/동파/우편물 점검',
    defaultCheckpoints: [
      '전 창호 개방 후 20분 이상 실내 교차 자연 환기 진행',
      '욕실·주방·세탁실·발코니 모든 배수구 통수 및 악취 트랩 확인',
      '보일러·분배기 동파 방지 상태, 난방 밸브 및 수압 점검',
      '발코니 외벽 창틀 실리콘 노후·누수 및 결로 흔적 정밀 확인',
      '우편함·현관문 부착 관리비 고지서 및 안내문 수거·촬영',
    ],
    deliverables: [
      '공실 환기·통수 작업 완료 증빙 사진 및 스마트안경 영상',
      '우편함·관리비 고지서 수거 및 촬영본 전달',
      '결로·동파·누수 예방 체크리스트 리포트',
    ],
    extraFieldsLabel: '공실 환기·통수 및 계절 관리 기록',
    extraFieldKeys: [
      { key: 'ventilationDuration', label: '자연 환기 수행 시간', placeholder: '예: 10:35 ~ 10:58 (23분 완료)' },
      { key: 'drainFlushStatus', label: '전 구간 배수 통수 상태', placeholder: '예: 욕실2·주방·세탁실·발코니 통수 완료' },
      { key: 'mailboxStatus', label: '우편물·관리비 고지서 처리', placeholder: '예: 고지서 2건 촬영 후 신발장 상단 보관' },
    ],
  },
  {
    id: 'moveout',
    num: '03 · 입·퇴실',
    categoryLabel: '입·퇴실',
    title: '입·퇴실 상태 확인',
    shortDesc: '입주 전·퇴실 직후 시설 파손, 빌트인 가전 작동, 전기·수도·가스 계량기 지침을 정확히 기록합니다.',
    duration: '4시간 기준 소요',
    meta: '시설·파손 대조 · 빌트인 가전 · 계량기 지침 촬영',
    defaultCheckpoints: [
      '벽지 오염·찢김, 마루 찍힘 및 창호 파손 등 원상복구 대상 부위 촬영',
      '냉장고·세탁기·인덕션·에어컨·비데 등 빌트인 가전 전원 및 작동 테스트',
      '리모컨·카드키·음식물쓰레기 카드 등 지급 비품 회수 여부 확인',
      '전기·수도·가스 계량기 현재 지침 촬영 및 정산 참고 메모 작성',
      '퇴실 청소 완료 상태 및 배수구·후드 청결도 점검',
    ],
    deliverables: [
      '입·퇴실 대조 파손·생활 스크래치 사진 및 영상 기록',
      '전기·수도·가스 계량기 최종 지침 근접 촬영본',
      '빌트인 가전·옵션 비품 작동 및 회수 확인표',
    ],
    extraFieldsLabel: '계량기 최종 지침 및 비품 회수 현황',
    extraFieldKeys: [
      { key: 'electricMeter', label: '전기 계량기 지침 (kWh)', placeholder: '예: 43,789.2 kWh' },
      { key: 'waterGasMeter', label: '수도 / 가스 계량기 지침', placeholder: '예: 수도 1,284.5 ㎥ / 가스 3,912.0 ㎥' },
      { key: 'returnedItems', label: '지급 비품 회수 내역', placeholder: '예: 카드키 2매, 공동현관 키 2개, 리모컨 3개' },
    ],
  },
  {
    id: 'supervision',
    num: '04 · 감독 대행',
    categoryLabel: '현장 감독 대행',
    title: '현장 감독 대행',
    shortDesc: '관리사무소·청소·수리 업체 방문 시 열쇠 전달, 동행 입회, 시공 품질 검수 및 최종 시건을 대행합니다.',
    duration: '8시간 기준 소요',
    meta: '업체 방문 입회 · 열쇠 전달 · 전후 비교 · 최종 시건',
    defaultCheckpoints: [
      '예약 시간 현장 사전 도착 및 호실 출입 개방·열쇠 전달 지원',
      '수리·청소·설치 업체 요청 범위 이행 여부 및 현장 동행 감독',
      '시공 전 상태와 작업 완료 후 마감 상태 비교 사진·영상 기록',
      '작업 중 발견된 추가 보수 필요사항 실시간 전달 및 소통 지원',
      '모든 인원 철수 후 창문 잠금, 전원 차단 및 보안 시건 최종 확인',
    ],
    deliverables: [
      '업체 방문 입회 및 시공 전·후 비교 사진·스마트안경 영상',
      '작업 완료 검수 체크 결과 및 현장 전달 메모',
      '퇴실 전 출입문 시건·소등·창호 잠금 최종 확인 인증',
    ],
    extraFieldsLabel: '방문 업체 입회 및 작업 검수 기록',
    extraFieldKeys: [
      { key: 'vendorInfo', label: '방문 업체명 / 작업자', placeholder: '예: 클린하우스 입주청소팀 (박팀장 2인)' },
      { key: 'attendanceTime', label: '입회 개방 ~ 철수 시건 시각', placeholder: '예: 09:00 개방 ~ 16:40 최종 시건' },
      { key: 'finalLockCheck', label: '최종 시건 및 전원 차단 인증', placeholder: '예: 도어락 잠금, 창호 6개소 잠금, 조명 소등 확인' },
    ],
  },
  {
    id: 'urgent',
    num: '05 · 긴급 확인',
    categoryLabel: '긴급 확인',
    title: '시설 이상 긴급 확인',
    shortDesc: '누수·파손·보일러 고장 등 급작스러운 시설 이상을 48시간 이내 방문해 원인 파악 및 업체를 연결합니다.',
    duration: '48시간 이내 긴급 방문 (현장 4시간 기준)',
    meta: '48시간 이내 처리 · 원인 진단 · 관리소 협의 · 보수 연계',
    defaultCheckpoints: [
      '천장·벽면·배관 주변 누수 발원지 및 습기 확산 범위 확인',
      '보일러 에러 코드, 분배기·밸브 누수 및 전기 차단기 작동 점검',
      '아래층·인접 세대 피해 여부 및 관리사무소 시설팀 공용부 확인 협의',
      '수리 업체 견적 산출에 필요한 현장 치수·자재 사양 촬영',
      '임시 조치 가능 사항 안내 및 후속 보수 일정 연결',
    ],
    deliverables: [
      '이상 발생 부위 정밀 촬영 사진 및 1인칭 현장 브리핑 영상',
      '관리사무소 확인 내용 및 1차 원인 추정 리포트',
      '전문 수리·보수 업체 견적 및 방문 연계 안내',
    ],
    extraFieldsLabel: '긴급 이상 진단 및 관리사무소·업체 연계 내역',
    extraFieldKeys: [
      { key: 'faultCodeOrCause', label: '발견 이상 및 에러 코드', placeholder: '예: 난방 분배기 3번 밸브 미세 누수 / 압력 0.7bar 저하' },
      { key: 'downstreamImpact', label: '인접/아래층 피해 및 공용부 여부', placeholder: '예: 아래층(1104호) 천장 피해 없음, 세대 전용 배관 판정' },
      { key: 'repairEstimateLink', label: '연계 보수 업체 및 예상 조치', placeholder: '예: 판교설비 긴급 견적(18만원) 접수 완료' },
    ],
  },
  {
    id: 'regular',
    num: '06 · 정기·촬영',
    categoryLabel: '정기 관리 · 기록 촬영',
    title: '정기 점검 · 기록 촬영',
    shortDesc: '월 단위 정기 방문으로 전월 대비 변동사항을 비교 보고하며 매도·임대·자산관리용 고해상도 촬영을 수행합니다.',
    duration: '월 단위 정기 방문 (회당 약 50~60분)',
    meta: '전월 대비 비교 리포트 · 계절별 예방 · 고해상도 촬영',
    defaultCheckpoints: [
      '직전 방문 점검표 기준 구역별 컨디션 변화 비교 기록',
      '계절별(장마철 누수·겨울철 동파·환절기 결로) 중점 예방 점검',
      '매물 소개 및 자산 이력 보관용 광각 사진·실내 동선 영상 촬영',
      '관리사무소 공지사항, 장기수선·점검 일정 확인 및 전달',
      '수리·청소 등 후속 조치가 필요한 항목 우선순위 안내',
    ],
    deliverables: [
      '전월 대비 변동사항 비교 점검 리포트',
      '매도·임대 및 시설 이력용 고해상도 실내 사진·동선 영상',
      '정기 환기·통수·우편물 및 계량기 누적 기록표',
    ],
    extraFieldsLabel: '전월 대비 변동 및 관리사무소 공지 요약',
    extraFieldKeys: [
      { key: 'monthComparison', label: '전월 대비 상태 변화 요약', placeholder: '예: 11월 대비 거실 마루·창호 결로 이상 없음 (양호 유지)' },
      { key: 'seasonalFocus', label: '계절별 중점 예방 조치', placeholder: '예: 동절기 외기 노출 배관 보온재 점검 및 보일러 외출모드 확인' },
      { key: 'complexNotice', label: '단지 공지 및 장기수선 일정', placeholder: '예: 12/15 승강기 정기점검 및 12/20 저수조 청소 안내 확인' },
    ],
  },
];

export const REPORT_STATUS_META: Record<
  ReportStatus,
  { label: string; shortLabel: string; tone: 'neutral' | 'amber' | 'rose' | 'blue' | 'emerald' }
> = {
  draft: { label: '인스펙터 작성 중', shortLabel: '작성 중', tone: 'neutral' },
  pending_manager: {
    label: '웹앱관리자 리뷰·승인 대기',
    shortLabel: '관리자 리뷰 대기',
    tone: 'amber',
  },
  revision_requested: { label: '보완 요청됨', shortLabel: '보완 요청', tone: 'rose' },
  pending_client: {
    label: '의뢰인(소유주) 리뷰·승인 대기',
    shortLabel: '의뢰인 리뷰 대기',
    tone: 'blue',
  },
  approved: {
    label: '최종 승인 완료 · PDF 발급 가능',
    shortLabel: '최종 승인 완료',
    tone: 'emerald',
  },
};
