import 'dart:convert';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:http/http.dart' as http;

class GoogleWorkspaceService {
  static const List<String> _scopes = [
    'email',
    'profile',
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/gmail.send',
    'https://www.googleapis.com/auth/calendar.events',
    'https://www.googleapis.com/auth/meetings.space.readonly',
  ];

  final GoogleSignIn _googleSignIn = GoogleSignIn(scopes: _scopes);
  GoogleSignInAccount? currentAccount;

  Future<GoogleSignInAccount?> signIn() async {
    currentAccount = await _googleSignIn.signIn();
    return currentAccount;
  }

  Future<void> signOut() async {
    await _googleSignIn.signOut();
    currentAccount = null;
  }

  Future<List<Map<String, dynamic>>> fetchGoogleMeetCalendarEvents() async {
    if (currentAccount == null) return [];
    final headers = await currentAccount!.authHeaders;
    final res = await http.get(
      Uri.parse(
        'https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=25&singleEvents=true&orderBy=startTime',
      ),
      headers: headers,
    );
    if (res.statusCode >= 400) return [];
    final data = jsonDecode(res.body);
    final items = (data['items'] as List? ?? []);
    return items
        .where((ev) => ev['hangoutLink'] != null || ev['conferenceData'] != null)
        .map<Map<String, dynamic>>((ev) => Map<String, dynamic>.from(ev))
        .toList();
  }

  Future<List<Map<String, dynamic>>> fetchRecentGmailMessages() async {
    if (currentAccount == null) return [];
    final headers = await currentAccount!.authHeaders;
    final res = await http.get(
      Uri.parse('https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=10'),
      headers: headers,
    );
    if (res.statusCode >= 400) return [];
    final data = jsonDecode(res.body);
    final messages = (data['messages'] as List? ?? []);
    return messages.map<Map<String, dynamic>>((m) => Map<String, dynamic>.from(m)).toList();
  }
}
