import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app/app.dart';
import 'app/providers.dart';
import 'firebase_options.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await initializeDateFormatting('es');
  final prefs = await SharedPreferences.getInstance();
  final firebaseReady = await _initFirebase();

  runApp(
    ProviderScope(
      overrides: [
        sharedPreferencesProvider.overrideWithValue(prefs),
        firebaseAvailableProvider.overrideWithValue(firebaseReady),
      ],
      child: const MiVozApp(),
    ),
  );
}

/// Inicializa Firebase si el proyecto está configurado. Si no, la app sigue
/// funcionando en modo demostración.
Future<bool> _initFirebase() async {
  try {
    await Firebase.initializeApp(
      options: DefaultFirebaseOptions.currentPlatform,
    );
    await _useEmulatorsIfRequested();
    return true;
  } catch (e) {
    debugPrint('Firebase no disponible, solo modo demostración: $e');
    return false;
  }
}

/// Solo para desarrollo: `--dart-define=MIVOZ_EMULADORES=10.0.2.2` (emulador
/// Android) o `=localhost` (Windows/web) conecta Auth y Firestore a los
/// emuladores de Firebase en esa computadora, sin tocar el proyecto real.
/// En las compilaciones normales la constante está vacía y no hace nada.
Future<void> _useEmulatorsIfRequested() async {
  const host = String.fromEnvironment('MIVOZ_EMULADORES');
  if (host.isEmpty) return;
  debugPrint('Mi Voz usa los EMULADORES de Firebase en $host');
  await FirebaseAuth.instance.useAuthEmulator(host, 9099);
  FirebaseFirestore.instanceFor(
    app: Firebase.app(),
    databaseId: firestoreDatabaseId,
  ).useFirestoreEmulator(host, 8080);
}
