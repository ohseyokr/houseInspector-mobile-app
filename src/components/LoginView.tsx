import React, { useState } from 'react';
import { ArrowRight, KeyRound, Mail, Smartphone, UserPlus } from 'lucide-react';
import {
  registerFirebaseWithEmail,
  signInFirebaseWithEmail,
  signInFirebaseWithGoogleBasic,
} from '../services/firebaseClient';

interface LoginViewProps {
  onLogin: (identifier: string, password: string) => Promise<void>;
  onFirebaseAuth: (
    idToken: string,
    options?: { isSignup?: boolean; requestedRole?: 'client' | 'inspector' }
  ) => Promise<void>;
  onOpenFlutterModal: () => void;
  loading: boolean;
  error: string | null;
}

type AuthMode = 'portal' | 'email_login' | 'email_signup';

const TEST_ACCOUNTS = [
  {
    username: 'staff1',
    roleLabel: '하우스인스펙터',
    gmail: 'wuaera@gmail.com',
    desc: '현장 방문 · 3자 연락 · 사진/영상 기록 · 6개 서비스 보고서 작성 및 제출',
  },
  {
    username: 'manager1',
    roleLabel: '웹앱관리자',
    gmail: 'uofficekr@gmail.com',
    desc: '제출된 보고서 웹앱 미리보기 리뷰 · 1차 승인 · 의뢰인 공유 처리',
  },
  {
    username: 'user1',
    roleLabel: '의뢰인 (주택소유주)',
    gmail: 'a4uprint@gmail.com',
    desc: 'Google Meet 화상 상담 · 웹앱 보고서 미리보기 리뷰 · 최종 승인 및 PDF 다운로드',
  },
];

export const LoginView: React.FC<LoginViewProps> = ({
  onLogin,
  onFirebaseAuth,
  onOpenFlutterModal,
  loading,
  error,
}) => {
  const [mode, setMode] = useState<AuthMode>('portal');
  const [identifier, setIdentifier] = useState('staff1');
  const [password, setPassword] = useState('11111');
  const [signupName, setSignupName] = useState('');
  const [signupRole, setSignupRole] = useState<'client' | 'inspector'>('client');
  const [localBusy, setLocalBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localNotice, setLocalNotice] = useState<string | null>(null);

  const isBusy = loading || localBusy;

  const handlePortalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLocalNotice(null);
    await onLogin(identifier, password);
  };

  const handleFirebaseEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalBusy(true);
    setLocalError(null);
    setLocalNotice(null);
    try {
      const { idToken } = await signInFirebaseWithEmail(identifier, password);
      await onFirebaseAuth(idToken, { isSignup: false });
    } catch (err: any) {
      setLocalError(err?.message || 'Firebase 이메일 로그인에 실패했습니다.');
    } finally {
      setLocalBusy(false);
    }
  };

  const handleFirebaseEmailSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalBusy(true);
    setLocalError(null);
    setLocalNotice(null);
    try {
      const { idToken, verificationSent } = await registerFirebaseWithEmail(
        identifier,
        password,
        signupName,
        signupRole
      );
      if (verificationSent) {
        setLocalNotice(
          '회원가입이 완료되어 이메일 인증 메일을 발송했습니다. 인증 완료 시 Firestore 실시간 동기화가 활성화됩니다.'
        );
      }
      await onFirebaseAuth(idToken, { isSignup: true, requestedRole: signupRole });
    } catch (err: any) {
      setLocalError(err?.message || 'Firebase 회원가입에 실패했습니다.');
    } finally {
      setLocalBusy(false);
    }
  };

  const handleFirebaseGoogleSignIn = async () => {
    setLocalBusy(true);
    setLocalError(null);
    setLocalNotice(null);
    try {
      const { idToken } = await signInFirebaseWithGoogleBasic();
      await onFirebaseAuth(idToken, { isSignup: false });
    } catch (err: any) {
      setLocalError(err?.message || 'Google OAuth 로그인에 실패했습니다.');
    } finally {
      setLocalBusy(false);
    }
  };

  const displayError = localError || error;

  return (
    <div className="min-h-[calc(100vh-65px)] bg-slate-50 py-12 px-4 sm:px-8">
      <div className="mx-auto max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between bg-white border border-slate-200 rounded-xl p-8">
          <div>
            <p className="text-xs font-medium text-slate-500">
              유한회사 에어하이진 · Ohseyokr 통합 플랫폼 (www.ohseyokr.com 연동)
            </p>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 leading-tight text-balance">
              하우스인스펙터 현장 업무 및 Firebase 통합 인증 포털
            </h1>
            <p className="mt-3 text-sm text-slate-600 leading-relaxed max-w-xl">
              단일 Firebase 프로젝트(gen-lang-client-0838886368)를 통해 Google OAuth 및 일반
              이메일/비밀번호 로그인·회원가입 세션을 통합하고, www.ohseyokr.com과 Flutter Android 16
              앱의 보고서·트래픽·AI 상담 데이터를 실시간 동기화합니다.
            </p>

            <div className="mt-8 border-t border-slate-200 pt-6">
              <p className="text-xs font-semibold text-slate-800 mb-3">
                역할별 테스트 계정 빠른 선택 (비밀번호 공통 11111)
              </p>
              <div className="space-y-2.5">
                {TEST_ACCOUNTS.map((acc) => {
                  const selected = mode === 'portal' && identifier === acc.username;
                  return (
                    <button
                      key={acc.username}
                      type="button"
                      onClick={() => {
                        setMode('portal');
                        setIdentifier(acc.username);
                        setPassword('11111');
                      }}
                      className={`w-full text-left rounded-lg border p-3.5 transition-colors ${
                        selected
                          ? 'border-slate-900 bg-slate-50'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {acc.roleLabel} ({acc.username})
                        </span>
                        <span className="font-mono-nums text-xs text-slate-600">{acc.gmail}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{acc.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mt-8 pt-5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <span className="text-xs text-slate-500">
              Android 16 (API 36) Flutter · Firebase 통합 소스 포함
            </span>
            <button
              type="button"
              onClick={onOpenFlutterModal}
              className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 hover:underline whitespace-nowrap shrink-0"
            >
              <Smartphone className="w-4 h-4" />
              Flutter Android 16 프로젝트 확인·다운로드
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-center">
          <h2 className="text-xl font-bold text-slate-900">통합 로그인 · 회원가입</h2>
          <p className="mt-1 text-xs text-slate-500">
            Google OAuth, Firebase 이메일/비밀번호 또는 테스트 포털 계정을 선택하세요.
          </p>

          <button
            type="button"
            disabled={isBusy}
            onClick={handleFirebaseGoogleSignIn}
            className="mt-5 w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60 transition-colors"
          >
            <Mail className="w-4 h-4 text-slate-700" />
            Google 계정으로 로그인 / 회원가입 (Firebase OAuth)
          </button>

          <div className="my-5 flex items-center gap-3 text-[11px] text-slate-400">
            <div className="flex-1 h-px bg-slate-200" />
            <span>또는 일반 계정 로그인</span>
            <div className="flex-1 h-px bg-slate-200" />
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg mb-4">
            <button
              type="button"
              onClick={() => {
                setMode('portal');
                setIdentifier('staff1');
                setPassword('11111');
                setLocalError(null);
              }}
              className={`py-1.5 text-[11px] font-semibold rounded-md transition-colors ${
                mode === 'portal' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              테스트 포털
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('email_login');
                setIdentifier('');
                setPassword('');
                setLocalError(null);
              }}
              className={`py-1.5 text-[11px] font-semibold rounded-md transition-colors ${
                mode === 'email_login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              이메일 로그인
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('email_signup');
                setIdentifier('');
                setPassword('');
                setLocalError(null);
              }}
              className={`py-1.5 text-[11px] font-semibold rounded-md transition-colors ${
                mode === 'email_signup' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              이메일 회원가입
            </button>
          </div>

          <form
            onSubmit={
              mode === 'portal'
                ? handlePortalSubmit
                : mode === 'email_login'
                  ? handleFirebaseEmailLogin
                  : handleFirebaseEmailSignup
            }
            className="space-y-3.5"
          >
            {mode === 'email_signup' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    이름 / 표시명
                  </label>
                  <input
                    type="text"
                    value={signupName}
                    onChange={(e) => setSignupName(e.target.value)}
                    placeholder="홍길동"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-slate-900"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    가입 역할 선택
                  </label>
                  <select
                    value={signupRole}
                    onChange={(e) =>
                      setSignupRole(e.target.value === 'inspector' ? 'inspector' : 'client')
                    }
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 bg-white"
                  >
                    <option value="client">의뢰인 (주택소유주)</option>
                    <option value="inspector">하우스인스펙터</option>
                  </select>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {mode === 'portal' ? '테스트 아이디 또는 Gmail' : '이메일 주소'}
              </label>
              <input
                type={mode === 'portal' ? 'text' : 'email'}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={mode === 'portal' ? 'staff1 또는 wuaera@gmail.com' : 'name@example.com'}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-slate-900"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                비밀번호 {mode === 'email_signup' && '(6자 이상)'}
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'portal' ? '11111' : '비밀번호 입력'}
                minLength={mode === 'email_signup' ? 6 : 1}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-slate-900"
                required
              />
            </div>

            {displayError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                {displayError}
              </div>
            )}

            {localNotice && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
                {localNotice}
              </div>
            )}

            <button
              type="submit"
              disabled={isBusy}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors"
            >
              {mode === 'email_signup' ? (
                <UserPlus className="w-4 h-4" />
              ) : mode === 'email_login' ? (
                <KeyRound className="w-4 h-4" />
              ) : (
                <ArrowRight className="w-4 h-4" />
              )}
              <span>
                {isBusy
                  ? '인증 처리 중...'
                  : mode === 'email_signup'
                    ? '이메일 회원가입 및 세션 통합'
                    : mode === 'email_login'
                      ? 'Firebase 이메일 로그인'
                      : '포털 테스트 로그인'}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
