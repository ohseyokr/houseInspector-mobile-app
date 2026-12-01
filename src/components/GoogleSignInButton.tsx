import React from 'react';
import { LogOut } from 'lucide-react';
import type { GoogleSessionState } from '../services/googleWorkspaceClient';

interface GoogleSignInButtonProps {
  session: GoogleSessionState;
  loading: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  expectedGmail?: string;
}

export const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({
  session,
  loading,
  onSignIn,
  onSignOut,
  expectedGmail,
}) => {
  if (session.user && session.accessToken) {
    const emailMatch =
      !expectedGmail ||
      session.user.email?.toLowerCase() === expectedGmail.toLowerCase();

    return (
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-900 truncate">
            Gmail 연결됨 · {session.user.email}
          </p>
          <p className="text-[11px] text-slate-500">
            {emailMatch
              ? 'Google Meet · Calendar · Gmail API 활성'
              : `권장 계정(${expectedGmail})과 다른 Gmail로 로그인됨`}
          </p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          Gmail 로그아웃
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onSignIn}
      disabled={loading}
      className="inline-flex items-center gap-2.5 px-4 py-2 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 active:scale-[0.99] transition-all text-xs font-medium text-slate-800 whitespace-nowrap shrink-0"
    >
      <span className="w-4 h-4 shrink-0">
        <svg viewBox="0 0 48 48" className="w-4 h-4 block">
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
        </svg>
      </span>
      <span>{loading ? 'Google 인증 중...' : 'Sign in with Google (Gmail 로그인)'}</span>
    </button>
  );
};
