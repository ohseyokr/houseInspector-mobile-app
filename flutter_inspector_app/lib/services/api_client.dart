import 'dart:convert';
import 'dart:io';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';
import '../models/inspection_models.dart';

class OhseyokrApiClient {
  String baseUrl;
  String? authToken;

  OhseyokrApiClient({required this.baseUrl});

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (authToken != null) 'Authorization': 'Bearer $authToken',
      };

  Future<UserAccount> login(String identifier, String password) async {
    final res = await http.post(
      Uri.parse('$baseUrl/api/auth/login'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'identifier': identifier,
        'password': password,
        'appSource': 'flutter_android16',
      }),
    );
    final body = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(body['error'] ?? '로그인 실패');
    }
    authToken = body['token'];
    return UserAccount.fromJson(body['user']);
  }

  Future<UserAccount> exchangeFirebaseSession(String firebaseIdToken, {bool isSignup = false}) async {
    final res = await http.post(
      Uri.parse('$baseUrl/api/auth/firebase-session'),
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer $firebaseIdToken',
      },
      body: jsonEncode({
        'idToken': firebaseIdToken,
        'appSource': 'flutter_android16',
        'isSignup': isSignup,
      }),
    );
    final body = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(body['error'] ?? 'Firebase 세션 통합 실패');
    }
    authToken = body['token'];
    return UserAccount.fromJson(body['user']);
  }

  Future<void> logTrafficEvent(String eventName, String path, {String? reportId, String? summary}) async {
    await http.post(
      Uri.parse('$baseUrl/api/v1/events/ingest'),
      headers: _headers,
      body: jsonEncode({
        'eventName': eventName,
        'appSource': 'flutter_android16',
        'path': path,
        if (reportId != null) 'reportId': reportId,
        if (summary != null) 'metadataSummary': summary,
      }),
    );
  }

  Future<void> logout() async {
    await http.post(Uri.parse('$baseUrl/api/auth/logout'), headers: _headers);
    authToken = null;
  }

  Future<Map<String, dynamic>> fetchWorkspace() async {
    final res = await http.get(Uri.parse('$baseUrl/api/workspace'), headers: _headers);
    final body = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(body['error'] ?? '워크스페이스 조회 실패');
    }
    return {
      'meetEvents': (body['meetEvents'] as List).map((e) => MeetEvent.fromJson(e)).toList(),
      'reports': (body['reports'] as List).map((e) => InspectionReport.fromJson(e)).toList(),
    };
  }

  Future<void> addThirdPartyContact(String reportId, Map<String, dynamic> payload) async {
    final res = await http.post(
      Uri.parse('$baseUrl/api/reports/$reportId/contacts'),
      headers: _headers,
      body: jsonEncode(payload),
    );
    if (res.statusCode >= 400) {
      throw Exception('사전 3자 연락 기록 저장 실패');
    }
  }

  Future<String> uploadMediaFile(File file) async {
    final req = http.MultipartRequest('POST', Uri.parse('$baseUrl/api/uploads'));
    if (authToken != null) {
      req.headers['Authorization'] = 'Bearer $authToken';
    }
    req.files.add(await http.MultipartFile.fromPath('file', file.path));
    final streamed = await req.send();
    final res = await http.Response.fromStream(streamed);
    final body = jsonDecode(res.body);
    if (res.statusCode >= 400) {
      throw Exception(body['error'] ?? '파일 업로드 실패');
    }
    return body['url'];
  }

  Future<void> attachMediaRecord(String reportId, Map<String, dynamic> payload) async {
    final res = await http.post(
      Uri.parse('$baseUrl/api/reports/$reportId/media'),
      headers: _headers,
      body: jsonEncode(payload),
    );
    if (res.statusCode >= 400) {
      throw Exception('현장 기록 저장 실패');
    }
  }

  Future<void> updateMediaRecord(
    String reportId,
    String mediaId,
    Map<String, dynamic> payload,
  ) async {
    final res = await http.patch(
      Uri.parse('$baseUrl/api/reports/$reportId/media/$mediaId'),
      headers: _headers,
      body: jsonEncode(payload),
    );
    if (res.statusCode >= 400) {
      throw Exception('현장 기록 수정 실패');
    }
  }

  Future<void> deleteMediaRecord(String reportId, String mediaId) async {
    final res = await http.delete(
      Uri.parse('$baseUrl/api/reports/$reportId/media/$mediaId'),
      headers: _headers,
    );
    if (res.statusCode >= 400) {
      throw Exception('현장 기록 삭제 실패');
    }
  }

  Future<void> updateReport(String reportId, Map<String, dynamic> payload) async {
    final res = await http.patch(
      Uri.parse('$baseUrl/api/reports/$reportId'),
      headers: _headers,
      body: jsonEncode(payload),
    );
    if (res.statusCode >= 400) {
      throw Exception('보고서 수정 저장 실패');
    }
  }

  Future<void> submitReportToManager(String reportId, String comment) async {
    final res = await http.post(
      Uri.parse('$baseUrl/api/reports/$reportId/submit'),
      headers: _headers,
      body: jsonEncode({'comment': comment}),
    );
    if (res.statusCode >= 400) {
      throw Exception('웹앱 관리자 리뷰 제출 실패');
    }
  }

  Future<File> downloadApprovedPdf(String reportId, String reportCode) async {
    final res = await http.get(
      Uri.parse('$baseUrl/api/reports/$reportId/pdf'),
      headers: _headers,
    );
    if (res.statusCode >= 400) {
      throw Exception('승인 완료된 보고서만 PDF를 내려받을 수 있습니다.');
    }
    final dir = await getApplicationDocumentsDirectory();
    final file = File('${dir.path}/Ohseyokr_$reportCode.pdf');
    await file.writeAsBytes(res.bodyBytes);
    return file;
  }
}
