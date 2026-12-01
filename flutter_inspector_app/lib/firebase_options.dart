import 'package:firebase_core/firebase_core.dart' show FirebaseOptions;

class OhseyokrFirebaseOptions {
  static const String firestoreDatabaseId =
      'ai-studio-ohseyokr-8c2f8b3b-b565-4621-a2f5-897a73ec3d4c';

  static const FirebaseOptions currentPlatform = FirebaseOptions(
    apiKey: String.fromEnvironment(
      'OHSEYOKR_FIREBASE_API_KEY',
      defaultValue: 'AIzaSyApVPpXRN_G6svznng4n53N_QsQ8ocK1dc',
    ),
    appId: '1:404169639311:web:37172826e8561770dff7fa',
    messagingSenderId: '404169639311',
    projectId: 'gen-lang-client-0838886368',
    authDomain: 'gen-lang-client-0838886368.firebaseapp.com',
    storageBucket: 'gen-lang-client-0838886368.firebasestorage.app',
  );
}
