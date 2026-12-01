import 'dart:io';
import 'package:firebase_analytics/firebase_analytics.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:open_filex/open_filex.dart';
import 'package:url_launcher/url_launcher.dart';
import 'firebase_options.dart';
import 'models/inspection_models.dart';
import 'services/api_client.dart';
import 'services/google_workspace_service.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp(options: OhseyokrFirebaseOptions.currentPlatform);
  runApp(const OhseyokrInspectorApp());
}

class OhseyokrInspectorApp extends StatelessWidget {
  const OhseyokrInspectorApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Ohseyokr 하우스인스펙터',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF1E3A5F),
          brightness: Brightness.light,
        ),
        scaffoldBackgroundColor: const Color(0xFFF8FAFC),
      ),
      home: const InspectorRootScreen(),
    );
  }
}

class InspectorRootScreen extends StatefulWidget {
  const InspectorRootScreen({super.key});

  @override
  State<InspectorRootScreen> createState() => _InspectorRootScreenState();
}

class _InspectorRootScreenState extends State<InspectorRootScreen> {
  final OhseyokrApiClient _api = OhseyokrApiClient(
    baseUrl: 'https://ais-dev-sc3gg2ywrmj25r3oebvmnf-223837733601.asia-east1.run.app',
  );
  final GoogleWorkspaceService _workspace = GoogleWorkspaceService();
  final ImagePicker _picker = ImagePicker();

  final TextEditingController _idController = TextEditingController(text: 'staff1');
  final TextEditingController _pwController = TextEditingController(text: '11111');

  UserAccount? _user;
  int _tabIndex = 0;
  bool _loading = false;
  List<MeetEvent> _meetEvents = [];
  List<InspectionReport> _reports = [];
  String? _selectedReportId;

  Future<void> _handleLogin() async {
    setState(() => _loading = true);
    try {
      final user = await _api.login(_idController.text.trim(), _pwController.text.trim());
      await _api.logTrafficEvent('login_portal', '/mobile/login', summary: '${user.username} 앱 로그인');
      await FirebaseAnalytics.instance.logLogin(loginMethod: 'portal_account');
      final data = await _api.fetchWorkspace();
      setState(() {
        _user = user;
        _meetEvents = data['meetEvents'];
        _reports = data['reports'];
        if (_reports.isNotEmpty) _selectedReportId = _reports.first.id;
      });
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _handleFirebaseEmailLogin({bool isSignup = false}) async {
    setState(() => _loading = true);
    try {
      final email = _idController.text.trim();
      final pw = _pwController.text.trim();
      final cred = isSignup
          ? await FirebaseAuth.instance.createUserWithEmailAndPassword(email: email, password: pw)
          : await FirebaseAuth.instance.signInWithEmailAndPassword(email: email, password: pw);
      final idToken = await cred.user?.getIdToken();
      if (idToken == null) throw Exception('Firebase ID 토큰 발급 실패');
      final user = await _api.exchangeFirebaseSession(idToken, isSignup: isSignup);
      await FirebaseAnalytics.instance.logEvent(
        name: isSignup ? 'sign_up' : 'login',
        parameters: {'uid': cred.user?.uid ?? '', 'app_source': 'flutter_android16'},
      );
      final data = await _api.fetchWorkspace();
      setState(() {
        _user = user;
        _meetEvents = data['meetEvents'];
        _reports = data['reports'];
        if (_reports.isNotEmpty) _selectedReportId = _reports.first.id;
      });
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _handleFirebaseGoogleSignIn() async {
    setState(() => _loading = true);
    try {
      final account = await _workspace.signIn();
      if (account == null) return;
      final auth = await account.authentication;
      final oauthCred = GoogleAuthProvider.credential(
        accessToken: auth.accessToken,
        idToken: auth.idToken,
      );
      final fbCred = await FirebaseAuth.instance.signInWithCredential(oauthCred);
      final fbIdToken = await fbCred.user?.getIdToken();
      if (fbIdToken == null) throw Exception('Firebase ID 토큰 발급 실패');
      final user = await _api.exchangeFirebaseSession(fbIdToken);
      await FirebaseAnalytics.instance.logLogin(loginMethod: 'google.com');
      final data = await _api.fetchWorkspace();
      setState(() {
        _user = user;
        _meetEvents = data['meetEvents'];
        _reports = data['reports'];
        if (_reports.isNotEmpty) _selectedReportId = _reports.first.id;
      });
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _refreshWorkspace() async {
    final data = await _api.fetchWorkspace();
    setState(() {
      _meetEvents = data['meetEvents'];
      _reports = data['reports'];
    });
  }

  Future<void> _capturePhotoOrVideo(bool isVideo, String reportId) async {
    final XFile? file = isVideo
        ? await _picker.pickVideo(source: ImageSource.camera)
        : await _picker.pickImage(source: ImageSource.camera, imageQuality: 85);
    if (file == null) return;
    setState(() => _loading = true);
    try {
      final uploadedUrl = await _api.uploadMediaFile(File(file.path));
      await _api.attachMediaRecord(reportId, {
        'type': isVideo ? 'video' : 'photo',
        'zone': '현장 점검 구역',
        'title': isVideo ? 'Android 16 현장 녹화 영상' : 'Android 16 현장 촬영 사진',
        'url': uploadedUrl,
        'mimeType': isVideo ? 'video/mp4' : 'image/jpeg',
        'note': '모바일 앱 현장에서 직접 촬영하여 저장됨',
      });
      await _refreshWorkspace();
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _openRevisionEditorSheet(InspectionReport report) async {
    final summaryCtrl = TextEditingController(text: report.overallSummary);
    final actionCtrl = TextEditingController(text: report.recommendedActions);
    final responseCtrl = TextEditingController(text: report.revisionResponse);

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) {
        return Padding(
          padding: EdgeInsets.only(
            left: 16,
            right: 16,
            top: 20,
            bottom: MediaQuery.of(ctx).viewInsets.bottom + 20,
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  '${report.reportCode} · 수정 보완 작성',
                  style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                ),
                if (report.revisionReason.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFFF1F2),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      '관리자 보완 요청: ${report.revisionReason}',
                      style: const TextStyle(fontSize: 12, color: Color(0xFF9F1239)),
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                TextField(
                  controller: summaryCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText: '종합 점검 소견 (수정)',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: actionCtrl,
                  maxLines: 2,
                  decoration: const InputDecoration(
                    labelText: '권장 후속 조치 (수정)',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: responseCtrl,
                  maxLines: 2,
                  decoration: const InputDecoration(
                    labelText: '관리자 보완 요청에 대한 조치 내역',
                    border: OutlineInputBorder(),
                  ),
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        onPressed: () async {
                          await _api.updateReport(report.id, {
                            'overallSummary': summaryCtrl.text.trim(),
                            'recommendedActions': actionCtrl.text.trim(),
                            'revisionResponse': responseCtrl.text.trim(),
                          });
                          await _refreshWorkspace();
                          if (ctx.mounted) Navigator.pop(ctx);
                        },
                        child: const Text('보완 내용 저장'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: FilledButton(
                        onPressed: () async {
                          await _api.updateReport(report.id, {
                            'overallSummary': summaryCtrl.text.trim(),
                            'recommendedActions': actionCtrl.text.trim(),
                            'revisionResponse': responseCtrl.text.trim(),
                          });
                          await _api.submitReportToManager(
                            report.id,
                            responseCtrl.text.trim().isNotEmpty
                                ? responseCtrl.text.trim()
                                : '모바일 보완 수정 완료 후 재제출',
                          );
                          await _refreshWorkspace();
                          if (ctx.mounted) Navigator.pop(ctx);
                        },
                        child: const Text('보완 완료·재제출'),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_user == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Ohseyokr 하우스인스펙터 (Android 16)')),
        body: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                '계정 로그인',
                style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 6),
              const Text('staff1 (wuaera@gmail.com) · manager1 · user1 / PW: 11111'),
              const SizedBox(height: 16),
              TextField(
                controller: _idController,
                decoration: const InputDecoration(labelText: '아이디 또는 Gmail', border: OutlineInputBorder()),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _pwController,
                obscureText: true,
                decoration: const InputDecoration(labelText: '비밀번호', border: OutlineInputBorder()),
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: _loading ? null : _handleLogin,
                child: Text(_loading ? '로그인 중...' : '포털 계정 로그인 (staff1/manager1/user1)'),
              ),
              const SizedBox(height: 10),
              OutlinedButton.icon(
                onPressed: _loading ? null : _handleFirebaseGoogleSignIn,
                icon: const Icon(Icons.g_mobiledata),
                label: const Text('Google OAuth 통합 로그인 (Firebase)'),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: TextButton(
                      onPressed: _loading ? null : () => _handleFirebaseEmailLogin(isSignup: false),
                      child: const Text('이메일 로그인'),
                    ),
                  ),
                  Expanded(
                    child: TextButton(
                      onPressed: _loading ? null : () => _handleFirebaseEmailLogin(isSignup: true),
                      child: const Text('이메일 회원가입'),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      );
    }

    final currentReport = _reports.firstWhere(
      (r) => r.id == _selectedReportId,
      orElse: () => _reports.first,
    );

    return Scaffold(
      appBar: AppBar(
        title: Text('${_user!.displayName} · ${_user!.boundGmail}', style: const TextStyle(fontSize: 15)),
        actions: [
          IconButton(
            tooltip: 'Gmail 로그인/로그아웃',
            icon: Icon(_workspace.currentAccount == null ? Icons.mail_outline : Icons.mark_email_read),
            onPressed: () async {
              if (_workspace.currentAccount == null) {
                await _workspace.signIn();
              } else {
                await _workspace.signOut();
              }
              setState(() {});
            },
          ),
          IconButton(
            tooltip: '로그아웃',
            icon: const Icon(Icons.logout),
            onPressed: () async {
              await _api.logout();
              setState(() => _user = null);
            },
          ),
        ],
      ),
      body: IndexedStack(
        index: _tabIndex,
        children: [
          // Tab 0: Google Meet Events
          ListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: _meetEvents.length,
            itemBuilder: (_, i) {
              final ev = _meetEvents[i];
              return Card(
                margin: const EdgeInsets.only(bottom: 12),
                child: ListTile(
                  title: Text(ev.title, style: const TextStyle(fontWeight: FontWeight.w600)),
                  subtitle: Text('${ev.propertyAddress}\n의뢰인: ${ev.clientEmail} · ${ev.startTime}'),
                  isThreeLine: true,
                  trailing: TextButton(
                    onPressed: () => launchUrl(Uri.parse(ev.meetUri)),
                    child: const Text('Meet'),
                  ),
                ),
              );
            },
          ),
          // Tab 1: Pre-visit 3rd Party Contacts
          ListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: currentReport.thirdPartyContacts.length,
            itemBuilder: (_, i) {
              final c = currentReport.thirdPartyContacts[i];
              return Card(
                margin: const EdgeInsets.only(bottom: 12),
                child: ListTile(
                  title: Text('[${c.partyType}] ${c.contactName} (${c.contactPhone})'),
                  subtitle: Text(
                    '약속: ${c.appointmentConfirmed ? c.appointmentDateTime : "미확정"}\n장소: ${c.meetingLocation}',
                  ),
                  isThreeLine: true,
                ),
              );
            },
          ),
          // Tab 2: Field Photo / Video Capture
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(currentReport.serviceTitle, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: () => _capturePhotoOrVideo(false, currentReport.id),
                        icon: const Icon(Icons.camera_alt),
                        label: const Text('현장 사진 촬영'),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: FilledButton.tonalIcon(
                        onPressed: () => _capturePhotoOrVideo(true, currentReport.id),
                        icon: const Icon(Icons.videocam),
                        label: const Text('현장 영상 녹화'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                Expanded(
                  child: ListView.builder(
                    itemCount: currentReport.mediaRecords.length,
                    itemBuilder: (_, i) {
                      final m = currentReport.mediaRecords[i];
                      return ListTile(
                        leading: Icon(m.type == 'photo' ? Icons.photo : Icons.video_file),
                        title: Text('${m.zone} - ${m.title}'),
                        subtitle: Text(m.note),
                        trailing: IconButton(
                          icon: const Icon(Icons.delete_outline),
                          onPressed: () async {
                            await _api.deleteMediaRecord(currentReport.id, m.id);
                            await _refreshWorkspace();
                          },
                        ),
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
          // Tab 3: 6-Service Reports & WebApp Review Sync + PDF Download
          ListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: _reports.length,
            itemBuilder: (_, i) {
              final r = _reports[i];
              return Card(
                margin: const EdgeInsets.only(bottom: 12),
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${r.reportCode} · ${r.serviceTitle}',
                          style: const TextStyle(fontWeight: FontWeight.bold)),
                      const SizedBox(height: 4),
                      Text('${r.propertyAddress} ${r.unitNumber}'),
                      const SizedBox(height: 4),
                      Text('상태: ${r.status}'),
                      if (r.status == 'revision_requested' && r.revisionReason.isNotEmpty) ...[
                        const SizedBox(height: 6),
                        Text(
                          '보완 요청 사유: ${r.revisionReason}',
                          style: const TextStyle(color: Color(0xFFBE123C), fontSize: 12),
                        ),
                      ],
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          if (r.status == 'draft' || r.status == 'revision_requested')
                            OutlinedButton.icon(
                              onPressed: () {
                                setState(() => _selectedReportId = r.id);
                                _openRevisionEditorSheet(r);
                              },
                              icon: const Icon(Icons.edit, size: 16),
                              label: Text(
                                r.status == 'revision_requested' ? '수정 보완하기' : '내용 편집',
                              ),
                            ),
                          if (r.status == 'draft' || r.status == 'revision_requested')
                            FilledButton(
                              onPressed: () async {
                                await _api.submitReportToManager(
                                  r.id,
                                  r.status == 'revision_requested'
                                      ? '모바일 현장 보완 수정 후 재제출'
                                      : '모바일 현장 보고서 제출',
                                );
                                await _refreshWorkspace();
                              },
                              child: Text(
                                r.status == 'revision_requested' ? '보완 후 재제출' : '관리자 리뷰 제출',
                              ),
                            ),
                          if (r.status == 'approved')
                            FilledButton.icon(
                              onPressed: () async {
                                final f = await _api.downloadApprovedPdf(r.id, r.reportCode);
                                await OpenFilex.open(f.path);
                              },
                              icon: const Icon(Icons.picture_as_pdf),
                              label: const Text('최종 PDF 다운로드'),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tabIndex,
        onDestinationSelected: (idx) => setState(() => _tabIndex = idx),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.video_call), label: 'Meet 일정'),
          NavigationDestination(icon: Icon(Icons.contacts), label: '3자 연락'),
          NavigationDestination(icon: Icon(Icons.camera_alt), label: '현장 기록'),
          NavigationDestination(icon: Icon(Icons.assignment_turned_in), label: '보고서/PDF'),
        ],
      ),
    );
  }
}
