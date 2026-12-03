import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';
import 'package:mi_voz/app/providers.dart';
import 'package:mi_voz/features/environment/data/environment_repository.dart';
import 'package:mi_voz/features/environment/domain/environment_status.dart';
import 'package:mi_voz/features/environment/presentation/environment_widgets.dart';
import 'package:mi_voz/models/app_user.dart';
import 'package:mi_voz/models/classroom.dart';
import 'package:mi_voz/models/communication_request.dart';
import 'package:mi_voz/models/environment_reading.dart';

import 'helpers.dart';

class _FakeEnvironment extends LocalEnvironmentRepository {
  _FakeEnvironment({this.device, this.reading});

  final SensorDevice? device;
  final EnvironmentReading? reading;
  List<int>? sentLevels;
  List<AvailableSensor> available = const [];
  AvailableSensor? claimed;
  String? claimedName;

  @override
  Stream<List<AvailableSensor>> watchAvailableSensors() =>
      Stream.value(available);

  @override
  Future<SensorDevice> claimDevice({
    required String classId,
    required AvailableSensor sensor,
    required String name,
    required AppUser actor,
  }) async {
    claimed = sensor;
    claimedName = name;
    return SensorDevice(
      deviceId: 'disp_${sensor.bridgeUid}',
      classId: classId,
      name: name,
      enabled: true,
    );
  }

  @override
  Future<void> setLighting({
    required SensorDevice device,
    required List<int> levels,
    required AppUser actor,
  }) async => sentLevels = levels;

  @override
  Stream<SensorDevice?> watchDevice(String classId) => Stream.value(device);

  @override
  Stream<EnvironmentReading?> watchLatest(String classId) =>
      Stream.value(reading);
}

const _device = SensorDevice(
  deviceId: 'disp_x',
  classId: 'c1',
  name: 'Sensor',
  enabled: true,
);

EnvironmentReading _reading({
  DateTime? at,
  double? temp = 24.5,
  double? hum = 48,
  double? sound = 75,
  SensorStatus status = SensorStatus.ok,
  bool simulated = false,
}) {
  final when = at ?? DateTime.now();
  return EnvironmentReading(
    classId: 'c1',
    deviceId: 'disp_x',
    status: status,
    measuredAt: when,
    receivedAt: when,
    temperatureC: temp,
    humidityPct: hum,
    soundLevel: sound,
    soundPeak: sound,
    simulated: simulated,
  );
}

const _class = Classroom(
  id: 'c1',
  name: '1.º A',
  ownerUid: 'u',
  teacherUids: ['u'],
);

Future<void> _pump(
  WidgetTester tester,
  EnvironmentRepository repo, {
  bool online = true,
  bool showWhenEmpty = false,
  List<Override> extra = const [],
}) async {
  final prefs = await demoPrefs();
  final connectivity = FakeConnectivity()..online = online;
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        ...testOverrides(prefs, connectivity: connectivity),
        environmentRepositoryProvider.overrideWithValue(repo),
        ...extra,
      ],
      child: MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: EnvironmentCard(
              classroom: _class,
              showWhenEmpty: showWhenEmpty,
            ),
          ),
        ),
      ),
    ),
  );
  for (var i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 50));
  }
}

void main() {
  group('Vigencia y niveles', () {
    final now = DateTime(2026, 11, 30, 10);

    test('reciente, desactualizado, sin datos y sin conexión', () {
      expect(
        EnvironmentStatus.freshness(_reading(at: now), online: true, now: now),
        EnvironmentFreshness.fresh,
      );
      expect(
        EnvironmentStatus.freshness(
          _reading(at: now.subtract(const Duration(minutes: 6))),
          online: true,
          now: now,
        ),
        EnvironmentFreshness.stale,
      );
      expect(
        EnvironmentStatus.freshness(null, online: true, now: now),
        EnvironmentFreshness.noData,
      );
      expect(
        EnvironmentStatus.freshness(_reading(at: now), online: false, now: now),
        EnvironmentFreshness.offline,
      );
    });

    test('umbrales orientativos configurables y validados', () {
      const t = EnvironmentThresholds();
      expect(EnvironmentStatus.temperature(16, t), EnvLevel.low);
      expect(EnvironmentStatus.temperature(22, t), EnvLevel.normal);
      expect(EnvironmentStatus.temperature(29, t), EnvLevel.high);
      expect(EnvironmentStatus.sound(10, t), EnvLevel.low);
      expect(EnvironmentStatus.sound(50, t), EnvLevel.moderate);
      expect(EnvironmentStatus.sound(80, t), EnvLevel.high);
      final custom = EnvironmentThresholds.fromMap({
        'soundModerate': 20,
        'soundHigh': 30,
      });
      expect(EnvironmentStatus.sound(25, custom), EnvLevel.moderate);
      // Umbrales incoherentes: se usan los predeterminados.
      final bad = EnvironmentThresholds.fromMap({
        'soundModerate': 90,
        'soundHigh': 10,
      });
      expect(bad.soundModerate, 40);
    });

    test('un valor faltante se muestra como "Sin dato", nunca como 0', () {
      expect(EnvironmentStatus.format(null, '°C'), 'Sin dato');
      expect(EnvironmentStatus.format(0, '°C'), '0.0 °C');
    });
  });

  group('Tarjeta "Ambiente del aula"', () {
    testWidgets('clase sin sensores: no muestra nada (o un aviso breve)', (
      tester,
    ) async {
      await _pump(tester, _FakeEnvironment());
      expect(find.textContaining('Ambiente del aula'), findsNothing);
      await _pump(tester, _FakeEnvironment(), showWhenEmpty: true);
      expect(
        find.text('Esta clase no tiene sensores configurados.'),
        findsOneWidget,
      );
    });

    testWidgets('datos recientes con nivel en texto', (tester) async {
      await _pump(
        tester,
        _FakeEnvironment(device: _device, reading: _reading()),
      );
      expect(find.text('Datos recientes'), findsOneWidget);
      expect(find.text('24.5 °C'), findsOneWidget);
      expect(find.text('75 de 100'), findsOneWidget);
      expect(find.text('Alto'), findsOneWidget);
      expect(find.textContaining('no dB'), findsOneWidget);
    });

    testWidgets('sensor asignado sin lecturas', (tester) async {
      await _pump(tester, _FakeEnvironment(device: _device));
      expect(find.text('Sensor sin datos'), findsOneWidget);
      expect(find.textContaining('°C'), findsNothing);
    });

    testWidgets('datos desactualizados indican la última lectura', (
      tester,
    ) async {
      await _pump(
        tester,
        _FakeEnvironment(
          device: _device,
          reading: _reading(
            at: DateTime.now().subtract(const Duration(minutes: 20)),
          ),
        ),
      );
      expect(find.textContaining('Datos desactualizados'), findsOneWidget);
      expect(find.textContaining('última lectura'), findsOneWidget);
    });

    testWidgets('sin conexión en el teléfono', (tester) async {
      await _pump(
        tester,
        _FakeEnvironment(device: _device, reading: _reading()),
        online: false,
      );
      expect(find.textContaining('Sin conexión'), findsOneWidget);
    });

    testWidgets('Arduino desconectado y valores faltantes', (tester) async {
      await _pump(
        tester,
        _FakeEnvironment(
          device: _device,
          reading: _reading(
            status: SensorStatus.disconnected,
            temp: null,
            hum: null,
            sound: null,
          ),
        ),
      );
      expect(
        find.textContaining('desconectado del programa puente'),
        findsOneWidget,
      );
      await _pump(
        tester,
        _FakeEnvironment(
          device: _device,
          reading: _reading(temp: null, status: SensorStatus.partial),
        ),
      );
      expect(find.text('Sin dato'), findsOneWidget);
    });

    testWidgets('datos simulados se marcan como de prueba', (tester) async {
      await _pump(
        tester,
        _FakeEnvironment(device: _device, reading: _reading(simulated: true)),
      );
      expect(find.byKey(const Key('environment-simulated')), findsOneWidget);
    });
  });

  group('Vincular sensor sin códigos', () {
    Future<void> pumpSection(WidgetTester tester, _FakeEnvironment repo) async {
      final prefs = await demoPrefs();
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            ...testOverrides(prefs),
            environmentRepositoryProvider.overrideWithValue(repo),
            currentUserProvider.overrideWithValue(
              const AppUser(
                uid: 'u',
                email: 'docente@ejemplo.test',
                displayName: 'Ana',
                role: AdultRole.docente,
              ),
            ),
          ],
          child: const MaterialApp(
            home: Scaffold(
              body: SingleChildScrollView(
                child: SensorSettingsSection(
                  classroom: _class,
                  canManage: true,
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('sin puentes encendidos explica qué hacer', (tester) async {
      await pumpSection(tester, _FakeEnvironment());
      await tester.tap(find.byKey(const Key('sensor-add')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('sensor-none-available')), findsOneWidget);
      expect(find.byKey(const Key('sensor-code')), findsNothing);
      final claim = tester.widget<FilledButton>(
        find.byKey(const Key('sensor-claim')),
      );
      expect(claim.onPressed, isNull, reason: 'no se puede vincular nada');
    });

    testWidgets('la docente elige el sensor de la lista y se vincula', (
      tester,
    ) async {
      final repo = _FakeEnvironment()
        ..available = [
          AvailableSensor(
            bridgeUid: 'puente1',
            label: 'Computadora del aula',
            announcedAt: DateTime(2026, 12, 3, 9, 30),
          ),
        ];
      await pumpSection(tester, repo);
      await tester.tap(find.byKey(const Key('sensor-add')));
      await tester.pumpAndSettle();
      expect(find.text('Computadora del aula'), findsOneWidget);
      expect(find.text('Conectado a las 09:30'), findsOneWidget);
      await tester.tap(find.byKey(const Key('sensor-option-puente1')));
      await tester.pump();
      await tester.tap(find.byKey(const Key('sensor-claim')));
      await tester.pumpAndSettle();
      expect(repo.claimed?.bridgeUid, 'puente1');
      expect(repo.claimedName, 'Sensor de 1.º A');
    });
  });

  group('Iluminación (6 LED en 3 zonas)', () {
    SensorDevice withLight(LightingState l) => SensorDevice(
      deviceId: 'disp_x',
      classId: 'c1',
      name: 'Sensor',
      enabled: true,
      lighting: l,
    );

    test('lee lo pedido y lo aplicado; detecta la petición en camino', () {
      final l = LightingState.fromMap({
        'lighting': {
          'levels': [60, 30, 0],
        },
        'lightingApplied': {
          'levels': [0, 0, 0],
        },
      });
      expect(l.requested, [60, 30, 0]);
      expect(l.pending, isTrue);
      expect(
        LightingState.fromMap({
          'lighting': {
            'levels': [150, 0, 0],
          },
        }).requested,
        isNull,
        reason: 'valores fuera de rango se ignoran',
      );
      expect(
        const LightingState(requested: [5, 5, 5], applied: [5, 5, 5]).pending,
        isFalse,
      );
    });

    testWidgets('estados: sin ajustar, en camino y aplicada', (tester) async {
      await _pump(
        tester,
        _FakeEnvironment(device: withLight(const LightingState())),
      );
      expect(find.text('Sin ajustar.'), findsOneWidget);

      await _pump(
        tester,
        _FakeEnvironment(
          device: withLight(const LightingState(requested: [60, 30, 0])),
        ),
      );
      final pending = tester.widget<Text>(
        find.byKey(const Key('light-status')),
      );
      expect(pending.data, contains('Enviando al aula'));
      expect(pending.data, contains('Zona 3 apagada'));
      expect(
        pending.data,
        contains('se aplicará al reconectar'),
        reason: 'sin lecturas recientes el puente no está activo',
      );

      await _pump(
        tester,
        _FakeEnvironment(
          device: withLight(
            const LightingState(requested: [60, 30, 0], applied: [60, 30, 0]),
          ),
          reading: _reading(),
        ),
      );
      expect(
        tester.widget<Text>(find.byKey(const Key('light-status'))).data,
        startsWith('Aplicada: Zona 1 60 % · Zona 2 30 % · Zona 3 apagada'),
      );
    });

    testWidgets('la docente ajusta y se envía la petición', (tester) async {
      final repo = _FakeEnvironment(
        device: withLight(const LightingState()),
        reading: _reading(),
      );
      await _pump(
        tester,
        repo,
        extra: [
          currentUserProvider.overrideWithValue(
            const AppUser(
              uid: 'u',
              email: 'docente@ejemplo.test',
              displayName: 'Ana',
              role: AdultRole.docente,
            ),
          ),
        ],
      );
      await tester.tap(find.byKey(const Key('light-adjust')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('light-half')));
      await tester.pump();
      expect(find.text('Zona 1: 50 %'), findsOneWidget);
      await tester.tap(find.byKey(const Key('light-save')));
      await tester.pumpAndSettle();
      expect(repo.sentLevels, [50, 50, 50]);
    });
  });

  testWidgets('solicitud sin contexto: "Sin datos ambientales disponibles"', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Column(
            children: [
              RequestEnvironmentCard(
                environment: null,
                requestTime: DateTime(2026, 11, 30, 10),
              ),
              RequestEnvironmentCard(
                environment: RequestEnvironment(
                  classId: 'c1',
                  entryId: 'disp_x_1',
                  measuredAt: DateTime(2026, 11, 30, 9, 59),
                  soundLevel: 72,
                  soundPeak: 90,
                ),
                requestTime: DateTime(2026, 11, 30, 10),
              ),
            ],
          ),
        ),
      ),
    );
    expect(find.text('Sin datos ambientales disponibles.'), findsOneWidget);
    expect(
      find.textContaining('Medido a las 09:59; solicitud a las 10:00'),
      findsOneWidget,
    );
    expect(find.textContaining('72 de 100 (máximo 90)'), findsOneWidget);
    expect(find.text('Temperatura: Sin dato'), findsOneWidget);
  });

  test('sin la nube no hay sensores y la solicitud no se bloquea', () async {
    const repo = LocalEnvironmentRepository();
    expect(await repo.watchDevice('c1').first, isNull);
    final attached = await repo.attachContext(
      request: CommunicationRequest(
        id: 'r',
        childId: 'n',
        childName: 'Leo',
        categoryId: 'me_molesta',
        categoryTitle: 'ME MOLESTA',
        message: 'Me molesta el ruido',
        emoji: 'me_molesta_ruido',
        priority: RequestPriority.normal,
        createdByUid: 'u',
        createdAt: DateTime.now(),
      ),
      classIds: const ['c1'],
      actor: const AppUser(
        uid: 'u',
        email: 'a@b.c',
        displayName: 'Ana',
        role: AdultRole.docente,
      ),
    );
    expect(attached, isFalse);
    unawaited(Future<void>.value());
  });
}
