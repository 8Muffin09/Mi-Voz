import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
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
}) async {
  final prefs = await demoPrefs();
  final connectivity = FakeConnectivity()..online = online;
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        ...testOverrides(prefs, connectivity: connectivity),
        environmentRepositoryProvider.overrideWithValue(repo),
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
