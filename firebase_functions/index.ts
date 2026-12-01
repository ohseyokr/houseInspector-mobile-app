/**
 * Firebase Cloud Functions v2 Gateway Template for gen-lang-client-0838886368
 * Deployable gateway bridging www.ohseyokr.com, WebApp, and Flutter Android 16
 * with Firebase ID Token verification, Secret Manager GEMINI_API_KEY protection,
 * SSE streaming, and Firestore persistence under /users/{uid}/ai_chats.
 */
import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { GoogleGenAI } from '@google/genai';

const geminiApiKey = defineSecret('GEMINI_API_KEY');
const ALLOWED_ORIGINS = [
  'https://www.ohseyokr.com',
  'http://www.ohseyokr.com',
  'https://ohseyokr.com',
];
const FIRESTORE_DATABASE_ID =
  'ai-studio-ohseyokr-8c2f8b3b-b565-4621-a2f5-897a73ec3d4c';

if (getApps().length === 0) {
  initializeApp();
}

export const ohseyokrAiGateway = onRequest(
  {
    region: 'asia-northeast3',
    secrets: [geminiApiKey],
    cors: ALLOWED_ORIGINS,
  },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method Not Allowed' });
      return;
    }

    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing Firebase ID Token' });
      return;
    }

    const idToken = authHeader.slice(7).trim();
    const decoded = await getAuth().verifyIdToken(idToken);
    const uid = decoded.uid;

    const prompt = String(req.body?.prompt || '').trim().slice(0, 4000);
    if (!prompt) {
      res.status(400).json({ error: 'Prompt is required' });
      return;
    }

    const ai = new GoogleGenAI({ apiKey: geminiApiKey.value() });
    const db = getFirestore(FIRESTORE_DATABASE_ID);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');

    const stream = await ai.models.generateContentStream({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          '당신은 유한회사 에어하이진(Ohseyokr) 주택 점검 및 고객 상담 전문 AI입니다.',
      },
    });

    let fullText = '';
    for await (const chunk of stream) {
      const delta = chunk.text || '';
      if (delta) {
        fullText += delta;
        res.write(`data: ${JSON.stringify({ delta })}\n\n`);
      }
    }

    await db.collection('users').doc(uid).collection('ai_chats').add({
      uid,
      prompt,
      response: fullText.slice(0, 12000),
      model: 'gemini-4-hydrogen',
      appSource: req.body?.appSource === 'flutter_android16' ? 'flutter_android16' : 'ohseyokr_web',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    res.write(`data: ${JSON.stringify({ done: true, fullText })}\n\n`);
    res.end();
  }
);
