import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../app/providers.dart';
import '../../../models/environment_reading.dart';
import '../domain/environment_status.dart';

/// Sensor de la clase (`null` = la clase no tiene sensores: el resto de Mi
/// Voz funciona igual).
final classSensorProvider = StreamProvider.family<SensorDevice?, String>((
  ref,
  classId,
) {
  ref.watch(sessionUidProvider);
  return ref.watch(environmentRepositoryProvider).watchDevice(classId);
});

final classEnvironmentProvider =
    StreamProvider.family<EnvironmentReading?, String>((ref, classId) {
      ref.watch(sessionUidProvider);
      return ref.watch(environmentRepositoryProvider).watchLatest(classId);
    });

/// Se recalcula cada 30 s para pasar de "recientes" a "desactualizados"
/// aunque no lleguen datos nuevos.
final environmentClockProvider = StreamProvider<DateTime>(
  (ref) => Stream.periodic(const Duration(seconds: 30), (_) => DateTime.now()),
);

final classEnvironmentFreshnessProvider =
    Provider.family<EnvironmentFreshness, String>((ref, classId) {
      ref.watch(environmentClockProvider);
      final online = ref.watch(onlineProvider).value ?? true;
      return EnvironmentStatus.freshness(
        ref.watch(classEnvironmentProvider(classId)).value,
        online: online,
      );
    });

/// Programas puente que esperan ser vinculados a una clase (se usa solo
/// mientras está abierto el diálogo "Vincular sensor").
final availableSensorsProvider =
    StreamProvider.autoDispose<List<AvailableSensor>>((ref) {
      ref.watch(sessionUidProvider);
      return ref.watch(environmentRepositoryProvider).watchAvailableSensors();
    });
