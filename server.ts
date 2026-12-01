import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  INITIAL_MEET_EVENTS,
  INITIAL_REPORTS,
  INITIAL_TRAFFIC_EVENTS,
  INITIAL_USERS,
  type StoredDatabase,
} from './server/seedData.js';
import { streamInspectionReportPdf } from './server/pdfGenerator.js';
import { streamFlutterProjectZip } from './server/flutterBundler.js';
import {
  applyOhseyokrCors,
  GEMINI_GATEWAY_MODEL,
  generateInspectionAssistantReply,
  getAllowedIntegrationOrigins,
  readFirebaseConfig,
  streamInspectionAssistantReply,
  verifyFirebaseIdToken,
} from './server/firebaseProtocol.js';
import type {
  AppSource,
  ApprovalRecord,
  FieldMediaRecord,
  InspectionReport,
  MeetEvent,
  ThirdPartyContactLog,
  TrafficEventRecord,
  UserAccount,
} from './src/types/inspection.js';
import { OHSEYOKR_SERVICES } from './src/types/inspection.js';

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'ohseyokr-db.json');
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function loadDatabase(): StoredDatabase {
  if (!fs.existsSync(DB_PATH)) {
    const initial: StoredDatabase = {
      users: INITIAL_USERS,
      meetEvents: INITIAL_MEET_EVENTS,
      reports: INITIAL_REPORTS,
      trafficEvents: INITIAL_TRAFFIC_EVENTS,
    };
    fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_PATH, 'utf8')) as StoredDatabase;
    const existingReports = parsed.reports?.length ? parsed.reports : INITIAL_REPORTS;
    const existingIds = new Set(existingReports.map((r) => r.id));
    const missingSeedReports = INITIAL_REPORTS.filter((r) => !existingIds.has(r.id));
    const mergedReports =
      missingSeedReports.length > 0
        ? [...existingReports, ...missingSeedReports]
        : existingReports;
    const trafficEvents =
      parsed.trafficEvents && parsed.trafficEvents.length > 0
        ? parsed.trafficEvents
        : INITIAL_TRAFFIC_EVENTS;
    const result: StoredDatabase = {
      users: parsed.users?.length ? parsed.users : INITIAL_USERS,
      meetEvents: parsed.meetEvents?.length ? parsed.meetEvents : INITIAL_MEET_EVENTS,
      reports: mergedReports,
      trafficEvents,
    };
    if (missingSeedReports.length > 0 || !parsed.trafficEvents?.length) {
      fs.writeFileSync(DB_PATH, JSON.stringify(result, null, 2), 'utf8');
    }
    return result;
  } catch {
    const initial: StoredDatabase = {
      users: INITIAL_USERS,
      meetEvents: INITIAL_MEET_EVENTS,
      reports: INITIAL_REPORTS,
      trafficEvents: INITIAL_TRAFFIC_EVENTS,
    };
    fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
}

let db: StoredDatabase = loadDatabase();
function saveDatabase() {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf8');
}

function recordServerTrafficEvent(input: {
  uid: string;
  actorEmail: string;
  eventName: string;
  appSource?: AppSource;
  sessionId?: string;
  path: string;
  reportId?: string;
  metadataSummary?: string;
}) {
  if (!db.trafficEvents) db.trafficEvents = [];
  const evt: TrafficEventRecord = {
    id: `evt_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    uid: String(input.uid || 'anonymous').slice(0, 128),
    actorEmail: String(input.actorEmail || '').slice(0, 160),
    eventName: String(input.eventName || 'app_event')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .slice(0, 80),
    appSource: input.appSource || 'inspector_portal',
    sessionId: String(input.sessionId || 'server_session').slice(0, 128),
    path: String(input.path || '/').slice(0, 240),
    reportId: input.reportId ? String(input.reportId).slice(0, 128) : undefined,
    metadataSummary: input.metadataSummary
      ? String(input.metadataSummary).slice(0, 500)
      : undefined,
    createdAt: new Date().toISOString(),
  };
  db.trafficEvents.unshift(evt);
  if (db.trafficEvents.length > 200) {
    db.trafficEvents = db.trafficEvents.slice(0, 200);
  }
  saveDatabase();
  return evt;
}

const sessions = new Map<string, UserAccount>();

function sanitizeUser(u: UserAccount & { password?: string }): UserAccount {
  const { password: _pw, ...rest } = u;
  return rest;
}

function makeCode(prefix: string): string {
  const dateStr = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}-${dateStr}-${rand}`;
}

function mapFirebaseUserToAccount(decoded: {
  uid: string;
  email?: string;
  name?: string;
  firebase?: { sign_in_provider?: string };
}, requestedRole?: string): UserAccount {
  const email = (decoded.email || '').trim().toLowerCase();
  const provider =
    decoded.firebase?.sign_in_provider === 'google.com' ? 'google.com' : 'password';

  if (email === 'uofficekr@gmail.com' || email === 'ohseyokr@gmail.com') {
    const baseMgr = db.users.find((u) => u.username === 'manager1');
    if (baseMgr) {
      return {
        ...sanitizeUser(baseMgr),
        boundGmail: email,
        firebaseUid: decoded.uid,
        authProvider: provider,
      };
    }
  }

  const matched = db.users.find((u) => u.boundGmail.toLowerCase() === email);
  if (matched) {
    return {
      ...sanitizeUser(matched),
      firebaseUid: decoded.uid,
      authProvider: provider,
    };
  }

  const role: UserAccount['role'] =
    requestedRole === 'inspector' ? 'inspector' : 'client';
  return {
    uid: decoded.uid,
    firebaseUid: decoded.uid,
    username: email.split('@')[0] || `fb_${decoded.uid.slice(0, 6)}`,
    role,
    roleLabel: role === 'inspector' ? '하우스인스펙터' : '의뢰인 (주택소유주)',
    displayName: String(decoded.name || email.split('@')[0] || 'Ohseyokr 회원'),
    boundGmail: email,
    phone: '',
    authProvider: provider,
  };
}

async function resolveAuthUser(req: express.Request): Promise<UserAccount | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const local = sessions.get(token);
  if (local) return local;
  const decoded = await verifyFirebaseIdToken(token);
  if (!decoded) return null;
  return mapFirebaseUserToAccount(decoded);
}

function getAuthUser(req: express.Request): UserAccount | null {
  return ((req as express.Request & { __authUser?: UserAccount | null }).__authUser) || null;
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '') || '.bin';
    const safeName = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
    cb(null, safeName);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));
  app.use('/api', applyOhseyokrCors);
  app.use('/api', async (req, _res, next) => {
    (req as express.Request & { __authUser?: UserAccount | null }).__authUser =
      await resolveAuthUser(req);
    next();
  });
  app.use('/uploads', express.static(UPLOAD_DIR));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'ohseyokr-inspector-platform' });
  });

  // Stage 1: Public Integration Discovery Config for www.ohseyokr.com & Mobile Clients
  app.get('/api/integration/config', (_req, res) => {
    const cfg = readFirebaseConfig();
    res.json({
      firebaseConfig: {
        projectId: cfg.projectId,
        appId: cfg.appId,
        apiKey: cfg.apiKey,
        authDomain: cfg.authDomain,
        firestoreDatabaseId: cfg.firestoreDatabaseId || '(default)',
        storageBucket: cfg.storageBucket || '',
        messagingSenderId: cfg.messagingSenderId || '',
        oAuthClientId: cfg.oAuthClientId || '',
      },
      allowedOrigins: getAllowedIntegrationOrigins(),
      endpoints: {
        firebaseSessionExchange: '/api/auth/firebase-session',
        aiStreamGateway: '/api/v1/ai/stream',
        aiGenerateGateway: '/api/v1/ai/generate',
        trafficEventsIngest: '/api/v1/events/ingest',
        trafficEventsList: '/api/v1/events',
        workspace: '/api/workspace',
      },
      collections: {
        userPublicProfile: '/users/{uid}/public/profile',
        userPrivateInfo: '/users/{uid}/private/info',
        userAiChats: '/users/{uid}/ai_chats/{chatId}',
        trafficEvents: '/traffic_events/{eventId}',
        syncedReports: '/synced_reports/{reportId}',
      },
    });
  });

  // Auth: login with local test accounts (user1 / staff1 / manager1, pw 11111) or bound gmail
  app.post('/api/auth/login', (req, res) => {
    const { identifier, password, appSource } = req.body || {};
    if (!identifier || !password) {
      res.status(400).json({ error: '아이디(또는 Gmail)와 비밀번호를 입력해 주세요.' });
      return;
    }
    const normalized = String(identifier).trim().toLowerCase();
    const matched = db.users.find(
      (u) =>
        (u.username.toLowerCase() === normalized || u.boundGmail.toLowerCase() === normalized) &&
        u.password === String(password)
    );
    if (!matched) {
      res.status(401).json({ error: '아이디 또는 비밀번호가 일치하지 않습니다.' });
      return;
    }
    const token = crypto.randomBytes(24).toString('hex');
    const cleanUser: UserAccount = { ...sanitizeUser(matched), authProvider: 'portal' };
    sessions.set(token, cleanUser);
    recordServerTrafficEvent({
      uid: cleanUser.uid,
      actorEmail: cleanUser.boundGmail,
      eventName: 'login_portal',
      appSource: appSource || 'inspector_portal',
      path: '/api/auth/login',
      metadataSummary: `${cleanUser.username} 포털 계정 로그인`,
    });
    res.json({ token, user: cleanUser });
  });

  // Stage 2: Firebase Authentication Session Exchange (Google OAuth + Email/Password + WebView Token)
  app.post('/api/auth/firebase-session', async (req, res) => {
    const bearer = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7).trim()
      : '';
    const idToken = String(req.body?.idToken || bearer || '').trim();
    if (!idToken) {
      res.status(400).json({ error: 'Firebase ID 토큰이 필요합니다.' });
      return;
    }
    const decoded = await verifyFirebaseIdToken(idToken);
    if (!decoded) {
      res.status(401).json({ error: '유효하지 않거나 만료된 Firebase ID 토큰입니다.' });
      return;
    }
    const appSource: AppSource =
      req.body?.appSource === 'ohseyokr_web' || req.body?.appSource === 'flutter_android16'
        ? req.body.appSource
        : 'inspector_portal';
    const userAccount = mapFirebaseUserToAccount(decoded, req.body?.requestedRole);
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, userAccount);

    const isSignup = Boolean(req.body?.isSignup);
    const provider = decoded.firebase?.sign_in_provider || 'password';
    recordServerTrafficEvent({
      uid: decoded.uid,
      actorEmail: decoded.email || userAccount.boundGmail,
      eventName: isSignup
        ? 'sign_up'
        : provider === 'google.com'
          ? 'login_google_oauth'
          : 'login_email_password',
      appSource,
      path: '/api/auth/firebase-session',
      metadataSummary: `${appSource} · ${provider} 세션 통합 인증 완료`,
    });

    res.json({
      token,
      user: userAccount,
      firebase: {
        uid: decoded.uid,
        email: decoded.email || '',
        emailVerified: Boolean(decoded.email_verified),
        provider,
      },
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      sessions.delete(authHeader.slice(7).trim());
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req, res) => {
    const user = getAuthUser(req);
    if (!user) {
      res.status(401).json({ error: '로그인이 필요합니다.' });
      return;
    }
    res.json({ user });
  });

  // Stage 4: Unified Traffic & Telemetry Events API (Web + ohseyokr.com + Flutter)
  app.get('/api/v1/events', (req, res) => {
    const user = getAuthUser(req);
    if (!user) {
      res.status(401).json({ error: '로그인이 필요합니다.' });
      return;
    }
    const allEvents = db.trafficEvents || [];
    const visible =
      user.role === 'admin'
        ? allEvents
        : allEvents.filter(
            (e) =>
              e.uid === user.uid ||
              e.uid === user.firebaseUid ||
              e.actorEmail.toLowerCase() === user.boundGmail.toLowerCase()
          );
    res.json({ events: visible.slice(0, 60) });
  });

  app.post('/api/v1/events/ingest', (req, res) => {
    const user = getAuthUser(req);
    if (!user) {
      res.status(401).json({ error: '로그인이 필요합니다.' });
      return;
    }
    const body = req.body || {};
    const appSource: AppSource =
      body.appSource === 'ohseyokr_web' || body.appSource === 'flutter_android16'
        ? body.appSource
        : 'inspector_portal';
    const evt = recordServerTrafficEvent({
      uid: user.firebaseUid || user.uid,
      actorEmail: String(body.actorEmail || user.boundGmail),
      eventName: String(body.eventName || 'page_view'),
      appSource,
      sessionId: String(body.sessionId || `sess_${user.uid}`),
      path: String(body.path || '/'),
      reportId: body.reportId ? String(body.reportId) : undefined,
      metadataSummary: body.metadataSummary ? String(body.metadataSummary) : undefined,
    });
    res.status(201).json({ event: evt });
  });

  // Stage 3: Server-Side Gemini Communication Gateway (HTTPS JSON & SSE Streaming)
  app.post('/api/v1/ai/generate', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) {
      res.status(401).json({ error: '로그인이 필요합니다.' });
      return;
    }
    const prompt = String(req.body?.prompt || '').trim();
    if (!prompt || prompt.length > 4000) {
      res.status(400).json({ error: '프롬프트는 1~4000자 이내여야 합니다.' });
      return;
    }
    const reportId = req.body?.reportId ? String(req.body.reportId) : undefined;
    const report = reportId ? db.reports.find((r) => r.id === reportId) : undefined;
    const systemInstruction = [
      '당신은 유한회사 에어하이진(Ohseyokr) 하우스인스펙터 현장 보고서 및 주택 관리 전문 AI 어시스턴트입니다.',
      '한국어로 명확하고 실무적인 어조로 답변하세요.',
      report
        ? `참고 보고서 정보: 문서번호=${report.reportCode}, 서비스=${report.serviceTitle}, 주소=${report.propertyAddress} ${report.unitNumber}, 상태=${report.status}, 소견=${report.overallSummary}, 권고조치=${report.recommendedActions}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const result = await generateInspectionAssistantReply({ prompt, systemInstruction });
      recordServerTrafficEvent({
        uid: user.firebaseUid || user.uid,
        actorEmail: user.boundGmail,
        eventName: 'ai_generate_complete',
        appSource: req.body?.appSource || 'inspector_portal',
        path: '/api/v1/ai/generate',
        reportId: report?.id,
        metadataSummary: `Gemini (${result.model}) 응답 생성 완료`,
      });
      res.json({ text: result.text, model: result.model });
    } catch (err: any) {
      res.status(502).json({ error: err?.message || 'Gemini 게이트웨이 처리 실패' });
    }
  });

  app.post('/api/v1/ai/stream', async (req, res) => {
    const user = getAuthUser(req);
    if (!user) {
      res.status(401).json({ error: '로그인이 필요합니다.' });
      return;
    }
    const prompt = String(req.body?.prompt || '').trim();
    if (!prompt || prompt.length > 4000) {
      res.status(400).json({ error: '프롬프트는 1~4000자 이내여야 합니다.' });
      return;
    }
    const reportId = req.body?.reportId ? String(req.body.reportId) : undefined;
    const report = reportId ? db.reports.find((r) => r.id === reportId) : undefined;
    const systemInstruction = [
      '당신은 유한회사 에어하이진(Ohseyokr) 하우스인스펙터 현장 보고서 및 주택 관리 전문 AI 어시스턴트입니다.',
      '한국어로 명확하고 실무적인 어조로 답변하세요.',
      report
        ? `참고 보고서 정보: 문서번호=${report.reportCode}, 서비스=${report.serviceTitle}, 주소=${report.propertyAddress} ${report.unitNumber}, 상태=${report.status}, 소견=${report.overallSummary}, 권고조치=${report.recommendedActions}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    try {
      const { fullText, model } = await streamInspectionAssistantReply({
        prompt,
        systemInstruction,
        onChunk: (delta) => {
          res.write(`data: ${JSON.stringify({ delta })}\n\n`);
        },
      });
      recordServerTrafficEvent({
        uid: user.firebaseUid || user.uid,
        actorEmail: user.boundGmail,
        eventName: 'ai_stream_complete',
        appSource: req.body?.appSource || 'inspector_portal',
        path: '/api/v1/ai/stream',
        reportId: report?.id,
        metadataSummary: `Gemini SSE (${model}) 스트리밍 완료`,
      });
      res.write(`data: ${JSON.stringify({ done: true, fullText, model })}\n\n`);
      res.end();
    } catch (err: any) {
      res.write(
        `data: ${JSON.stringify({ error: err?.message || `Gemini (${GEMINI_GATEWAY_MODEL}) 스트리밍 오류` })}\n\n`
      );
      res.end();
    }
  });

  // Workspace aggregate endpoint for both WebApp & Flutter Android 16 client
  app.get('/api/workspace', (req, res) => {
    const user = getAuthUser(req);
    if (!user) {
      res.status(401).json({ error: '로그인이 필요합니다.' });
      return;
    }
    res.json({
      user,
      users: db.users.map(sanitizeUser),
      services: OHSEYOKR_SERVICES,
      meetEvents: db.meetEvents,
      reports: db.reports,
    });
  });

  // Google Meet / Consultation events
  app.get('/api/meet-events', (req, res) => {
    const user = getAuthUser(req);
    if (!user) {
      res.status(401).json({ error: '로그인이 필요합니다.' });
      return;
    }
    res.json({ meetEvents: db.meetEvents });
  });

  app.post('/api/meet-events', (req, res) => {
    const user = getAuthUser(req);
    if (!user) {
      res.status(401).json({ error: '로그인이 필요합니다.' });
      return;
    }
    const body = req.body || {};
    const newEvent: MeetEvent = {
      id: `meet_${Date.now()}`,
      eventCode: makeCode('MEET'),
      reportId: body.reportId || undefined,
      serviceId: body.serviceId || 'general',
      title: String(body.title || '[Google Meet] 의뢰인 화상 상담'),
      clientName: String(body.clientName || '이소유 의뢰인 (user1)'),
      clientEmail: String(body.clientEmail || 'a4uprint@gmail.com'),
      inspectorName: String(body.inspectorName || user.displayName),
      inspectorEmail: String(body.inspectorEmail || 'wuaera@gmail.com'),
      managerEmail: 'uofficekr@gmail.com',
      propertyAddress: String(body.propertyAddress || '수도권 신도시 아파트/오피스텔'),
      startTime: String(body.startTime || new Date().toISOString()),
      endTime: String(body.endTime || new Date(Date.now() + 30 * 60000).toISOString()),
      meetUri: String(
        body.meetUri || `https://meet.google.com/ohs-${crypto.randomBytes(2).toString('hex')}-2026`
      ),
      calendarEventId: body.calendarEventId,
      source: body.source === 'google_calendar' ? 'google_calendar' : 'ohseyokr_sync',
      status: body.status || 'scheduled',
      summaryNote: String(body.summaryNote || ''),
    };
    db.meetEvents.unshift(newEvent);
    saveDatabase();
    res.status(201).json({ meetEvent: newEvent });
  });

  // Reports CRUD
  app.get('/api/reports', (req, res) => {
    const user = getAuthUser(req);
    if (!user) {
      res.status(401).json({ error: '로그인이 필요합니다.' });
      return;
    }
    res.json({ reports: db.reports });
  });

  app.post('/api/reports', (req, res) => {
    const user = getAuthUser(req);
    if (!user || (user.role !== 'inspector' && user.role !== 'admin')) {
      res.status(403).json({ error: '인스펙터 또는 관리자만 보고서를 생성할 수 있습니다.' });
      return;
    }
    const body = req.body || {};
    const serviceDef = OHSEYOKR_SERVICES.find((s) => s.id === body.serviceId) || OHSEYOKR_SERVICES[0];
    const nowIso = new Date().toISOString();
    const newReport: InspectionReport = {
      id: `rpt_${Date.now()}`,
      reportCode: makeCode('OHS'),
      serviceId: serviceDef.id,
      serviceTitle: `${serviceDef.num.split('·')[0].trim()} · ${serviceDef.title}`,
      isExample: false,
      propertyAddress: String(body.propertyAddress || '경기 성남시 분당구 판교역로 146'),
      propertyType: body.propertyType === '오피스텔' ? '오피스텔' : '아파트',
      unitNumber: String(body.unitNumber || '101동 1001호'),
      scheduledDate: String(body.scheduledDate || nowIso.slice(0, 16).replace('T', ' ')),
      visitedAt: nowIso,
      clientUsername: 'user1',
      clientName: '이소유 의뢰인 (user1)',
      clientGmail: 'a4uprint@gmail.com',
      inspectorUsername: user.username,
      inspectorName: user.displayName,
      inspectorGmail: user.boundGmail,
      managerUsername: 'manager1',
      managerName: '박총괄 관리자 (manager1)',
      managerGmail: 'uofficekr@gmail.com',
      linkedMeetEventId: body.linkedMeetEventId,
      linkedMeetSummary: body.linkedMeetSummary,
      linkedMeetUri: body.linkedMeetUri,
      thirdPartyContacts: Array.isArray(body.thirdPartyContacts) ? body.thirdPartyContacts : [],
      mediaRecords: Array.isArray(body.mediaRecords) ? body.mediaRecords : [],
      checklist:
        Array.isArray(body.checklist) && body.checklist.length > 0
          ? body.checklist
          : serviceDef.defaultCheckpoints.map((cp, idx) => ({
              id: `chk_${Date.now()}_${idx}`,
              zone: `점검 항목 ${idx + 1}`,
              itemLabel: cp,
              status: 'ok',
              statusText: '특이사항 없음',
              inspectorNote: '',
            })),
      serviceSpecificData: body.serviceSpecificData || {},
      overallSummary: String(body.overallSummary || ''),
      recommendedActions: String(body.recommendedActions || ''),
      status: 'draft',
      history: [],
      updatedAt: nowIso,
    };
    db.reports.unshift(newReport);
    saveDatabase();
    res.status(201).json({ report: newReport });
  });

  app.patch('/api/reports/:id', (req, res) => {
    const user = getAuthUser(req);
    if (!user || (user.role !== 'inspector' && user.role !== 'admin')) {
      res.status(403).json({ error: '수정 권한이 없습니다.' });
      return;
    }
    const idx = db.reports.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: '보고서를 찾을 수 없습니다.' });
      return;
    }
    const current = db.reports[idx];
    const body = req.body || {};
    const updated: InspectionReport = {
      ...current,
      ...body,
      id: current.id,
      reportCode: current.reportCode,
      updatedAt: new Date().toISOString(),
    };
    db.reports[idx] = updated;
    saveDatabase();
    res.json({ report: updated });
  });

  // Add Pre-Visit 3rd-Party Contact & Appointment Location
  app.post('/api/reports/:id/contacts', (req, res) => {
    const user = getAuthUser(req);
    if (!user || (user.role !== 'inspector' && user.role !== 'admin')) {
      res.status(403).json({ error: '연락 기록 등록 권한이 없습니다.' });
      return;
    }
    const report = db.reports.find((r) => r.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: '보고서를 찾을 수 없습니다.' });
      return;
    }
    const body = req.body || {};
    const entry: ThirdPartyContactLog = {
      id: `tpc_${Date.now()}`,
      partyType: body.partyType || '관리사무소',
      contactName: String(body.contactName || ''),
      contactPhone: String(body.contactPhone || ''),
      contactMethod: body.contactMethod || '전화',
      contactedAt: String(body.contactedAt || new Date().toISOString()),
      contactResult: body.contactResult || '통화완료',
      appointmentConfirmed: Boolean(body.appointmentConfirmed),
      appointmentDateTime: String(body.appointmentDateTime || ''),
      meetingLocation: String(body.meetingLocation || ''),
      accessInstructions: String(body.accessInstructions || ''),
      memo: String(body.memo || ''),
    };
    report.thirdPartyContacts.unshift(entry);
    report.updatedAt = new Date().toISOString();
    saveDatabase();
    res.status(201).json({ report, contact: entry });
  });

  app.delete('/api/reports/:id/contacts/:contactId', (req, res) => {
    const user = getAuthUser(req);
    if (!user || (user.role !== 'inspector' && user.role !== 'admin')) {
      res.status(403).json({ error: '삭제 권한이 없습니다.' });
      return;
    }
    const report = db.reports.find((r) => r.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: '보고서를 찾을 수 없습니다.' });
      return;
    }
    report.thirdPartyContacts = report.thirdPartyContacts.filter(
      (c) => c.id !== req.params.contactId
    );
    report.updatedAt = new Date().toISOString();
    saveDatabase();
    res.json({ report });
  });

  // Upload real photo or video file + attach to inspection report
  app.post('/api/uploads', upload.single('file'), (req, res) => {
    const user = getAuthUser(req);
    if (!user) {
      res.status(401).json({ error: '로그인이 필요합니다.' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: '업로드된 파일이 없습니다.' });
      return;
    }
    res.json({
      url: `/uploads/${req.file.filename}`,
      mimeType: req.file.mimetype,
      size: req.file.size,
      originalName: req.file.originalname,
    });
  });

  app.post('/api/reports/:id/media', (req, res) => {
    const user = getAuthUser(req);
    if (!user || (user.role !== 'inspector' && user.role !== 'admin')) {
      res.status(403).json({ error: '현장 기록 저장 권한이 없습니다.' });
      return;
    }
    const report = db.reports.find((r) => r.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: '보고서를 찾을 수 없습니다.' });
      return;
    }
    const body = req.body || {};
    const record: FieldMediaRecord = {
      id: `med_${Date.now()}`,
      type: body.type || 'photo',
      zone: String(body.zone || '기타 구역'),
      title: String(body.title || '현장 점검 기록'),
      url: String(body.url || ''),
      mimeType: String(body.mimeType || 'image/jpeg'),
      durationSec: body.durationSec ? Number(body.durationSec) : undefined,
      capturedAt: new Date().toISOString(),
      capturedBy: `${user.username} (${user.boundGmail})`,
      note: String(body.note || ''),
    };
    report.mediaRecords.unshift(record);
    report.updatedAt = new Date().toISOString();
    saveDatabase();
    res.status(201).json({ report, media: record });
  });

  app.patch('/api/reports/:id/media/:mediaId', (req, res) => {
    const user = getAuthUser(req);
    if (!user || (user.role !== 'inspector' && user.role !== 'admin')) {
      res.status(403).json({ error: '현장 기록 수정 권한이 없습니다.' });
      return;
    }
    const report = db.reports.find((r) => r.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: '보고서를 찾을 수 없습니다.' });
      return;
    }
    const media = report.mediaRecords.find((m) => m.id === req.params.mediaId);
    if (!media) {
      res.status(404).json({ error: '미디어 기록을 찾을 수 없습니다.' });
      return;
    }
    const body = req.body || {};
    if (body.zone !== undefined) media.zone = String(body.zone);
    if (body.title !== undefined) media.title = String(body.title);
    if (body.note !== undefined) media.note = String(body.note);
    report.updatedAt = new Date().toISOString();
    saveDatabase();
    res.json({ report, media });
  });

  app.delete('/api/reports/:id/media/:mediaId', (req, res) => {
    const user = getAuthUser(req);
    if (!user || (user.role !== 'inspector' && user.role !== 'admin')) {
      res.status(403).json({ error: '현장 기록 삭제 권한이 없습니다.' });
      return;
    }
    const report = db.reports.find((r) => r.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: '보고서를 찾을 수 없습니다.' });
      return;
    }
    report.mediaRecords = report.mediaRecords.filter(
      (m) => m.id !== req.params.mediaId
    );
    report.updatedAt = new Date().toISOString();
    saveDatabase();
    res.json({ report });
  });

  // Stage 1: Inspector submits (or resubmits after revision) -> automatically enters WebApp Manager Preview Review
  app.post('/api/reports/:id/submit', (req, res) => {
    const user = getAuthUser(req);
    if (!user || (user.role !== 'inspector' && user.role !== 'admin')) {
      res.status(403).json({ error: '인스펙터만 보고서를 제출할 수 있습니다.' });
      return;
    }
    const report = db.reports.find((r) => r.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: '보고서를 찾을 수 없습니다.' });
      return;
    }
    const wasRevision = report.status === 'revision_requested';
    const nowIso = new Date().toISOString();
    const commentText = String(
      req.body?.comment ||
        (wasRevision
          ? '관리자 보완요청 사항 수정·보완 완료 후 재제출'
          : '현장 점검 완료 후 웹앱관리자 미리보기 리뷰 제출')
    );
    const rec: ApprovalRecord = {
      actorUsername: user.username,
      actorName: user.displayName,
      actorGmail: user.boundGmail,
      decision: wasRevision ? 'resubmitted' : 'submitted',
      comment: commentText,
      timestamp: nowIso,
    };
    if (wasRevision) {
      report.revisionResponse = commentText;
    }
    report.status = 'pending_manager';
    report.submittedToManagerAt = nowIso;
    report.history.push(rec);
    report.updatedAt = nowIso;
    saveDatabase();
    res.json({ report });
  });

  // Stage 2: WebApp Manager reviews preview & approves (or requests revision)
  app.post('/api/reports/:id/manager-review', (req, res) => {
    const user = getAuthUser(req);
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: '웹앱관리자(manager1)만 1차 승인을 처리할 수 있습니다.' });
      return;
    }
    const report = db.reports.find((r) => r.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: '보고서를 찾을 수 없습니다.' });
      return;
    }
    const decision = req.body?.decision === 'revision_requested' ? 'revision_requested' : 'approved';
    const nowIso = new Date().toISOString();
    const rec: ApprovalRecord = {
      actorUsername: user.username,
      actorName: user.displayName,
      actorGmail: user.boundGmail,
      decision,
      comment: String(
        req.body?.comment ||
          (decision === 'approved'
            ? '웹앱 미리보기 리뷰 완료 — 의뢰인 최종 검토로 공유 승인합니다.'
            : '현장 사진 및 보충 설명 보완 후 재제출해 주세요.')
      ),
      timestamp: nowIso,
    };
    report.managerReview = rec;
    report.status = decision === 'approved' ? 'pending_client' : 'revision_requested';
    report.history.push(rec);
    report.updatedAt = nowIso;
    saveDatabase();
    res.json({ report });
  });

  // Stage 3: Client (Homeowner) reviews preview & gives final approval -> unlocks PDF
  app.post('/api/reports/:id/client-review', (req, res) => {
    const user = getAuthUser(req);
    if (!user || (user.role !== 'client' && user.role !== 'admin')) {
      res.status(403).json({ error: '의뢰인(user1)만 최종 승인을 처리할 수 있습니다.' });
      return;
    }
    const report = db.reports.find((r) => r.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: '보고서를 찾을 수 없습니다.' });
      return;
    }
    if (report.status !== 'pending_client' && report.status !== 'approved') {
      res.status(400).json({ error: '웹앱관리자 승인이 먼저 완료되어야 의뢰인 리뷰가 가능합니다.' });
      return;
    }
    const decision = req.body?.decision === 'revision_requested' ? 'revision_requested' : 'approved';
    const nowIso = new Date().toISOString();
    const rec: ApprovalRecord = {
      actorUsername: user.username,
      actorName: user.displayName,
      actorGmail: user.boundGmail,
      decision,
      comment: String(
        req.body?.comment ||
          (decision === 'approved'
            ? '웹앱 미리보기 리뷰 확인 완료 — 최종 점검 보고서를 승인합니다.'
            : '추가 확인이 필요한 항목이 있어 보완을 요청합니다.')
      ),
      timestamp: nowIso,
    };
    report.clientReview = rec;
    report.status = decision === 'approved' ? 'approved' : 'revision_requested';
    report.history.push(rec);
    report.updatedAt = nowIso;
    saveDatabase();
    res.json({ report });
  });

  // Stage 4: Final PDF Download (only unlocked after both Manager + Client approvals)
  app.get('/api/reports/:id/pdf', (req, res) => {
    const tokenQuery = typeof req.query.token === 'string' ? req.query.token : '';
    const user = getAuthUser(req) || (tokenQuery ? sessions.get(tokenQuery) || null : null);
    if (!user) {
      res.status(401).json({ error: 'PDF 다운로드를 위해 로그인이 필요합니다.' });
      return;
    }
    const report = db.reports.find((r) => r.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: '보고서를 찾을 수 없습니다.' });
      return;
    }
    if (report.status !== 'approved') {
      res.status(403).json({
        error: '웹앱관리자 및 의뢰인 최종 승인이 모두 완료된 보고서만 PDF를 내려받을 수 있습니다.',
      });
      return;
    }
    recordServerTrafficEvent({
      uid: user.firebaseUid || user.uid,
      actorEmail: user.boundGmail,
      eventName: 'pdf_download',
      appSource: 'inspector_portal',
      path: `/api/reports/${report.id}/pdf`,
      reportId: report.id,
      metadataSummary: `${report.reportCode} 최종 PDF 문서 발급`,
    });
    streamInspectionReportPdf(report, res);
  });

  // Download full Flutter Android 16 source project ZIP
  app.get('/api/flutter/archive', (_req, res) => {
    streamFlutterProjectZip(res);
  });

  // Vite dev / static production serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ohseyokr Inspector & Report Platform listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
