import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';

import '../../../core/services/firestore_paths.dart';
import '../../../core/utils/app_exception.dart';
import '../../../models/app_user.dart';
import '../../../models/communication_request.dart';
import '../../../models/environment_reading.dart';
import '../domain/environment_status.dart';

/// Sensores y ambiente del aula.
abstract class EnvironmentRepository {
  /// Sensor asignado a la clase (`null` si no tiene).
  Stream<SensorDevice?> watchDevice(String classId);

  /// Último resumen publicado (`null` si aún no hay).
  Stream<EnvironmentReading?> watchLatest(String classId);

  /// Asigna a la clase el puente que mostró [pairingCode] (solo quien
  /// administra la clase).
  Future<SensorDevice> claimDevice({
    required String classId,
    required String pairingCode,
    required String name,
    required AppUser actor,
  });

  Future<void> updateThresholds(SensorDevice device, EnvironmentThresholds t);

  Future<void> removeDevice(SensorDevice device);

  /// Pide una intensidad (0–100 %) para cada zona de luz. La aplica el
  /// Arduino cuando el programa puente la recoge (≈ 15 s).
  Future<void> setLighting({
    required SensorDevice device,
    required List<int> levels,
    required AppUser actor,
  });

  /// Guarda en la solicitud una copia (con referencia) del resumen medido
  /// cerca de cuando el servidor la recibió. Devuelve `false` si no hay
  /// datos recientes. Nunca bloquea ni retrasa la solicitud.
  Future<bool> attachContext({
    required CommunicationRequest request,
    required List<String> classIds,
    required AppUser actor,
  });
}

/// Sin la nube no hay puente: la clase simplemente no tiene sensores.
class LocalEnvironmentRepository implements EnvironmentRepository {
  const LocalEnvironmentRepository();

  static const _message =
      'Los sensores del aula necesitan la versión conectada a internet.';

  @override
  Stream<SensorDevice?> watchDevice(String classId) => Stream.value(null);

  @override
  Stream<EnvironmentReading?> watchLatest(String classId) => Stream.value(null);

  @override
  Future<SensorDevice> claimDevice({
    required String classId,
    required String pairingCode,
    required String name,
    required AppUser actor,
  }) => throw const AppException(_message);

  @override
  Future<void> updateThresholds(SensorDevice device, EnvironmentThresholds t) =>
      throw const AppException(_message);

  @override
  Future<void> removeDevice(SensorDevice device) =>
      throw const AppException(_message);

  @override
  Future<void> setLighting({
    required SensorDevice device,
    required List<int> levels,
    required AppUser actor,
  }) => throw const AppException(_message);

  @override
  Future<bool> attachContext({
    required CommunicationRequest request,
    required List<String> classIds,
    required AppUser actor,
  }) async => false;
}

class FirebaseEnvironmentRepository implements EnvironmentRepository {
  FirebaseEnvironmentRepository(this._db);

  final FirebaseFirestore _db;

  static const devices = 'sensor_devices';
  static const pairings = 'sensor_pairings';

  DocumentReference<Map<String, dynamic>> _latest(String classId) =>
      _db.doc('${FirestorePaths.classroom(classId)}/environment/latest');

  CollectionReference<Map<String, dynamic>> _history(String classId) => _db
      .collection('${FirestorePaths.classroom(classId)}/environment_history');

  @override
  Stream<SensorDevice?> watchDevice(String classId) => _db
      .collection(devices)
      .where('classId', isEqualTo: classId)
      .limit(1)
      .snapshots()
      .map(
        (q) =>
            q.docs.isEmpty ? null : SensorDevice.fromMap(q.docs.first.data()),
      )
      // Sin permiso (otra clase) o sin red: se comporta como "sin sensor";
      // el resto de Mi Voz sigue funcionando.
      .handleError((Object _) {}, test: (e) => e is FirebaseException);

  @override
  Stream<EnvironmentReading?> watchLatest(String classId) =>
      _latest(classId)
          .snapshots()
          .map((d) => d.exists ? EnvironmentReading.fromMap(d.data()!) : null)
          .handleError((Object _) {}, test: (e) => e is FirebaseException);

  @override
  Future<SensorDevice> claimDevice({
    required String classId,
    required String pairingCode,
    required String name,
    required AppUser actor,
  }) async {
    final code = pairingCode.trim().toUpperCase().replaceAll(
      RegExp(r'[\s-]'),
      '',
    );
    final pairingRef = _db.collection(pairings).doc(code);
    try {
      final pairing = await pairingRef.get(
        const GetOptions(source: Source.server),
      );
      final data = pairing.data();
      if (data == null) {
        throw const AppException(
          'No encontramos ese código de sensor. Revisa el que muestra el '
          'programa puente o genera uno nuevo.',
        );
      }
      final deviceId = 'disp_${code.toLowerCase()}';
      final device = {
        'deviceId': deviceId,
        'classId': classId,
        'name': name.trim().isEmpty ? 'Sensor del aula' : name.trim(),
        'bridgeUid': data['bridgeUid'],
        'pairingCode': code,
        'assignedBy': actor.uid,
        'assignedAt': FieldValue.serverTimestamp(),
        'enabled': true,
        'thresholds': const EnvironmentThresholds().toMap(),
      };
      await (_db.batch()
            ..set(_db.collection(devices).doc(deviceId), device)
            ..delete(pairingRef))
          .commit()
          .timeout(const Duration(seconds: 20));
      return SensorDevice.fromMap(device);
    } on TimeoutException {
      throw const OfflineException();
    } on FirebaseException catch (e) {
      if (e.code == 'unavailable') throw const OfflineException();
      if (e.code == 'permission-denied') {
        throw const AppException(
          'No se pudo vincular: el código venció (dura 30 minutos) o no '
          'administras esta clase.',
        );
      }
      rethrow;
    }
  }

  @override
  Future<void> updateThresholds(SensorDevice device, EnvironmentThresholds t) {
    if (!t.isValid) {
      throw const AppException(
        'Revisa los umbrales: cada valor mínimo debe ser menor que el máximo.',
      );
    }
    return _db.collection(devices).doc(device.deviceId).update({
      'thresholds': t.toMap(),
    });
  }

  @override
  Future<void> removeDevice(SensorDevice device) =>
      _db.collection(devices).doc(device.deviceId).delete();

  @override
  Future<void> setLighting({
    required SensorDevice device,
    required List<int> levels,
    required AppUser actor,
  }) async {
    if (!LightingState.validLevels(levels)) {
      throw const AppException('Cada zona debe estar entre 0 y 100 %.');
    }
    try {
      await _db.collection(devices).doc(device.deviceId).update({
        'lighting': {
          'levels': levels,
          'updatedBy': actor.uid,
          'updatedAt': FieldValue.serverTimestamp(),
        },
      });
    } on FirebaseException catch (e) {
      if (e.code == 'permission-denied') {
        throw const AppException(
          'Solo las docentes de esta clase pueden cambiar la iluminación.',
        );
      }
      rethrow;
    }
  }

  @override
  Future<bool> attachContext({
    required CommunicationRequest request,
    required List<String> classIds,
    required AppUser actor,
  }) async {
    final received = request.deliveredAt;
    if (received == null || classIds.isEmpty) return false;
    for (final classId in classIds) {
      try {
        final q = await _history(classId)
            .where(
              'measuredAt',
              isLessThanOrEqualTo: Timestamp.fromDate(
                received.add(EnvironmentStatus.contextAfter),
              ),
            )
            .orderBy('measuredAt', descending: true)
            .limit(1)
            .get();
        if (q.docs.isEmpty) continue;
        final entry = q.docs.first;
        final h = entry.data();
        final measured = (h['measuredAt'] as Timestamp?)?.toDate();
        if (measured == null ||
            measured.isBefore(
              received.subtract(EnvironmentStatus.contextBefore),
            )) {
          continue;
        }
        await _db
            .collection(
              FirestorePaths.childSub(request.childId, FirestorePaths.requests),
            )
            .doc(request.id)
            .update({
              'environment': {
                'classId': classId,
                'entryId': entry.id,
                'deviceId': h['deviceId'],
                'temperatureC': h['temperatureC'],
                'humidityPct': h['humidityPct'],
                'soundLevel': h['soundLevel'],
                'soundPeak': h['soundPeak'],
                'measuredAt': h['measuredAt'],
                'source': h['source'],
                'status': h['status'],
                'attachedBy': actor.uid,
                'attachedAt': FieldValue.serverTimestamp(),
              },
            });
        return true;
      } on FirebaseException {
        // Sin permiso para esa clase o sin red: se intenta la siguiente; la
        // solicitud no se ve afectada.
        continue;
      }
    }
    return false;
  }
}
