import fs from 'fs';
import path from 'path';
import type express from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { GoogleGenAI } from '@google/genai';

interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  oAuthClientId?: string;
}

export function readFirebaseConfig(): FirebaseAppletConfig {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  return JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as FirebaseAppletConfig;
}

const cfg = readFirebaseConfig();

// Initialize Firebase Admin SDK strictly with projectId for ID token verification (requires no IAM).
const adminApp =
  getApps().length > 0
    ? getApp()
    : initializeApp({
        projectId: cfg.projectId,
      });

export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken | null> {
  if (!idToken || idToken.split('.').length !== 3) return null;
  try {
    return await getAdminAuth(adminApp).verifyIdToken(idToken);
  } catch {
    return null;
  }
}

export function getAllowedIntegrationOrigins(): string[] {
  const origins = [
    'https://www.ohseyokr.com',
    'http://www.ohseyokr.com',
    'https://ohseyokr.com',
    'http://ohseyokr.com',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ];
  if (process.env.APP_URL) {
    try {
      origins.push(new URL(process.env.APP_URL).origin);
    } catch {
      // ignore invalid APP_URL
    }
  }
  return Array.from(new Set(origins));
}

export function applyOhseyokrCors(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const origin = req.headers.origin;
  const allowed = getAllowedIntegrationOrigins();
  if (origin && allowed.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Authorization, Content-Type, X-Ohseyokr-App, X-Requested-With'
    );
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}

export const GEMINI_GATEWAY_MODEL = 'gemini-4-hydrogen';

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('서버 환경 변수 GEMINI_API_KEY가 설정되지 않았습니다.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function generateInspectionAssistantReply(params: {
  prompt: string;
  systemInstruction: string;
}): Promise<{ text: string; model: string }> {
  const ai = createGeminiClient();
  const response = await ai.models.generateContent({
    model: GEMINI_GATEWAY_MODEL,
    contents: params.prompt,
    config: {
      systemInstruction: params.systemInstruction,
    },
  });
  return {
    text: (response.text || '').trim() || '응답을 생성하지 못했습니다.',
    model: GEMINI_GATEWAY_MODEL,
  };
}

export async function streamInspectionAssistantReply(params: {
  prompt: string;
  systemInstruction: string;
  onChunk: (delta: string) => void;
}): Promise<{ fullText: string; model: string }> {
  const ai = createGeminiClient();
  const stream = await ai.models.generateContentStream({
    model: GEMINI_GATEWAY_MODEL,
    contents: params.prompt,
    config: {
      systemInstruction: params.systemInstruction,
    },
  });

  let fullText = '';
  for await (const chunk of stream) {
    const delta = chunk.text || '';
    if (delta) {
      fullText += delta;
      params.onChunk(delta);
    }
  }
  return {
    fullText: fullText.trim(),
    model: GEMINI_GATEWAY_MODEL,
  };
}
