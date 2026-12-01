import React from 'react';
import { Download, FolderCode, Smartphone, X } from 'lucide-react';

interface FlutterPackageModalProps {
  open: boolean;
  onClose: () => void;
}

const FLUTTER_FILES = [
  {
    path: 'flutter_inspector_app/pubspec.yaml',
    desc: 'Flutter 3.27+ / google_sign_in / camera / image_picker / video_player / http / open_filex',
  },
  {
    path: 'flutter_inspector_app/android/app/build.gradle.kts',
    desc: 'Android 16 타깃 설정 (compileSdk = 36, targetSdk = 36, minSdk = 26, Java 17)',
  },
  {
    path: 'flutter_inspector_app/android/app/src/main/AndroidManifest.xml',
    desc: 'Android 16 CAMERA / RECORD_AUDIO / READ_MEDIA_IMAGES / READ_MEDIA_VIDEO / INTERNET 권한',
  },
  {
    path: 'flutter_inspector_app/lib/main.dart',
    desc: 'Material 3 4탭 인스펙터 앱 (Meet 일정 · 3자 연락 · 사진/영상 촬영 · 6개 서비스 보고서 및 PDF)',
  },
  {
    path: 'flutter_inspector_app/lib/services/google_workspace_service.dart',
    desc: '본인 Gmail 로그인·로그아웃 및 Google Calendar/Meet·Gmail API 연동',
  },
  {
    path: 'flutter_inspector_app/lib/services/api_client.dart',
    desc: '현재 웹앱 백엔드(/api/auth/login, /api/reports, /api/uploads, /api/reports/:id/pdf) 실시간 연동',
  },
];

export const FlutterPackageModal: React.FC<FlutterPackageModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-5 h-5 text-slate-900" />
            <h2 className="text-base font-bold text-slate-900">
              Flutter Android 16 (API 36) 모바일 앱 소스 패키지
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 leading-relaxed">
            <p className="font-semibold">APK 직접 컴파일 환경 안내</p>
            <p className="mt-1">
              현재 실행 중인 웹 프리뷰 컨테이너(Debian Node.js 4GB RAM)에는 Flutter SDK 및 Android 16
              SDK(API 36)·Gradle·JDK 빌드 도구가 설치되어 있지 않아 서버 내부에서 <code className="font-mono-nums">.apk</code> 바이너리를 직접 생성할 수 없습니다.
              대신 현재 웹앱 백엔드와 100% 연동되는 <strong>완전한 Flutter Android 16 프로젝트 전체 소스(.zip)</strong>를 바로 내려받으실 수 있으며, 웹앱 내 <strong>Android 16 모바일 현장 모드</strong>에서 동일한 모든 기능을 즉시 실행해 보실 수 있습니다.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-bold text-slate-900 mb-2.5 flex items-center gap-1.5">
              <FolderCode className="w-4 h-4" />
              포함된 Flutter Android 16 프로젝트 구성
            </h3>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {FLUTTER_FILES.map((f) => (
                <div key={f.path} className="p-3">
                  <p className="font-mono-nums text-xs font-semibold text-slate-900">{f.path}</p>
                  <p className="text-xs text-slate-600 mt-0.5">{f.desc}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg bg-slate-900 text-slate-100 p-4 text-xs">
            <p className="text-slate-400 mb-1.5">로컬 Flutter 환경에서 Android 16 APK 생성 명령어</p>
            <pre className="font-mono-nums leading-relaxed overflow-x-auto">
{`unzip ohseyokr_inspector_flutter_android16.zip
cd ohseyokr_inspector_flutter_android16
flutter pub get
flutter build apk --release`}
            </pre>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
          >
            닫기
          </button>
          <a
            href="/api/flutter/archive"
            download="ohseyokr_inspector_flutter_android16.zip"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800"
          >
            <Download className="w-4 h-4" />
            Flutter Android 16 소스 ZIP 다운로드
          </a>
        </div>
      </div>
    </div>
  );
};
