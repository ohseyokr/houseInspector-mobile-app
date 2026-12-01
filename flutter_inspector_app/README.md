# Ohseyokr 하우스인스펙터 업무용 Android 16 Flutter 앱

`https://www.ohseyokr.com` (유한회사 에어하이진) 하우스인스펙터를 위한 Android 16 (API 36) 전용 Flutter 모바일 앱 프로젝트입니다.

## 주요 기능
- **계정 로그인 및 Gmail 연동**:
  - Test 계정 (`staff1` → `wuaera@gmail.com`, `manager1` → `uofficekr@gmail.com`, `user1` → `a4uprint@gmail.com`, 비밀번호 `11111`)
  - 본인 Gmail 계정 OAuth 로그인/로그아웃 및 Gmail 메시지·Google Calendar/Meet 이벤트 동기화
- **방문 전 3자 사전 연락 및 약속 장소 기록**:
  - 세입자 / 공인중개사 / 관리사무소 / 청소업체 / 수리업체 구분별 연락 결과, 약속 확정 여부, 약속 일시, 약속 장소 및 출입 안내 저장
- **현장 상태 촬영 사진 · 녹화 영상 · 텍스트 기록**:
  - Android 16 카메라 사진 촬영, 현장/스마트안경 영상 녹화 및 구역별 텍스트 메모 업로드
- **6개 서비스 상세 점검보고서 작성 및 웹앱 2단계 승인**:
  - 6개 서비스(일반 상태 점검, 공실 점검 관리, 입·퇴실 상태 확인, 현장 감독 대행, 시설 이상 긴급 확인, 정기 점검·기록 촬영) 보고서 작성
  - 제출 시 웹앱(`manager1`) 미리보기 리뷰 자동 공유 → 관리자 승인 → 의뢰인(`user1`) 웹앱 리뷰 승인 → 최종 PDF 내려받기

## Android 16 APK 빌드 방법
```bash
flutter pub get
flutter build apk --release
# 생성 경로: build/app/outputs/flutter-apk/app-release.apk
```
