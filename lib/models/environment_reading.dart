import '../core/utils/json_utils.dart';

/// Estado que publica el puente junto con cada resumen.
enum SensorStatus {
  /// Temperatura, humedad y sonido válidos en la ventana.
  ok,

  /// Algún sensor sin lecturas válidas (los demás sí).
  partial,

  /// El Arduino respondió, pero sin lecturas válidas.
  noSamples,

  /// El puente no tiene el Arduino conectado por USB.
  disconnected,
}

/// Resumen de las condiciones del aula en una ventana de tiempo (por
/// defecto 60 s). Lo publica el programa puente (Arduino → USB → PC →
/// Firestore) en `classes/{classId}/environment/latest` y en
/// `classes/{classId}/environment_history/{deviceId_inicioVentana}`.
///
/// Describe el ambiente; no dice nada sobre cómo se siente un niño. El
/// sonido es un indicador relativo 0–100 del sensor MAX4466 (amplitud),
/// **no decibeles**: no hay un procedimiento de calibración validado.
/// Los valores ausentes son `null`, nunca 0.
class EnvironmentReading {
  const EnvironmentReading({
    required this.classId,
    required this.deviceId,
    required this.status,
    required this.measuredAt,
    this.temperatureC,
    this.humidityPct,
    this.soundLevel,
    this.soundPeak,
    this.receivedAt,
    this.windowStart,
    this.samples = 0,
    this.invalidSamples = 0,
    this.simulated = false,
  });

  final String classId;
  final String deviceId;
  final SensorStatus status;

  /// Temperatura en °C (mediana de la ventana).
  final double? temperatureC;

  /// Humedad relativa en % (mediana de la ventana).
  final double? humidityPct;

  /// Sonido relativo 0–100 (promedio de la ventana).
  final double? soundLevel;

  /// Sonido relativo 0–100 (máximo de la ventana).
  final double? soundPeak;

  /// Fin de la ventana, según el reloj de la computadora del puente.
  final DateTime measuredAt;

  /// Cuándo lo recibió el servidor (hora confiable de Firestore).
  final DateTime? receivedAt;
  final DateTime? windowStart;
  final int samples;
  final int invalidSamples;

  /// Datos de prueba generados por el puente con `--simular`: la app los
  /// marca siempre como simulados.
  final bool simulated;

  bool get hasAnyValue =>
      temperatureC != null || humidityPct != null || soundLevel != null;

  factory EnvironmentReading.fromMap(Map<String, dynamic> map) {
    double? num_(Object? v) => v is num ? v.toDouble() : null;
    return EnvironmentReading(
      classId: readString(map['classId']) ?? '',
      deviceId: readString(map['deviceId']) ?? '',
      status: enumByName(
        SensorStatus.values,
        map['status'],
        SensorStatus.noSamples,
      ),
      temperatureC: num_(map['temperatureC']),
      humidityPct: num_(map['humidityPct']),
      soundLevel: num_(map['soundLevel']),
      soundPeak: num_(map['soundPeak']),
      measuredAt:
          parseDate(map['measuredAt']) ??
          DateTime.fromMillisecondsSinceEpoch(0),
      receivedAt: parseDate(map['receivedAt']),
      windowStart: parseDate(map['windowStart']),
      samples: readInt(map['samples'], 0),
      invalidSamples: readInt(map['invalidSamples'], 0),
      simulated: map['source'] == 'simulated',
    );
  }
}

/// Sensor (Arduino + puente) asignado a una clase por quien la administra.
class SensorDevice {
  const SensorDevice({
    required this.deviceId,
    required this.classId,
    required this.name,
    required this.enabled,
    this.thresholds = const EnvironmentThresholds(),
    this.lighting = const LightingState(),
  });

  final String deviceId;
  final String classId;
  final String name;
  final bool enabled;
  final EnvironmentThresholds thresholds;
  final LightingState lighting;

  factory SensorDevice.fromMap(Map<String, dynamic> map) => SensorDevice(
    deviceId: readString(map['deviceId']) ?? '',
    classId: readString(map['classId']) ?? '',
    name: readString(map['name']) ?? 'Sensor del aula',
    enabled: readBool(map['enabled'], true),
    thresholds: EnvironmentThresholds.fromMap(readMap(map['thresholds'])),
    lighting: LightingState.fromMap(map),
  );
}

/// Programa puente sin clase que se anunció como disponible
/// (`sensor_pairings/{bridgeUid}`). La docente lo elige de una lista.
class AvailableSensor {
  const AvailableSensor({
    required this.bridgeUid,
    required this.label,
    this.announcedAt,
  });

  final String bridgeUid;
  final String label;
  final DateTime? announcedAt;

  factory AvailableSensor.fromMap(String id, Map<String, dynamic> map) =>
      AvailableSensor(
        bridgeUid: readString(map['bridgeUid']) ?? id,
        label: readString(map['label']) ?? 'Sensor del aula',
        announcedAt: parseDate(map['createdAt']),
      );
}

/// Iluminación del aula: 6 LED en 3 zonas de dos, intensidad 0–100 %.
///
/// [requested] es lo que pidió una docente en Mi Voz; [applied] lo que el
/// Arduino confirmó (lo informa el programa puente). Mientras no coinciden,
/// la petición está en camino.
class LightingState {
  const LightingState({
    this.requested,
    this.requestedAt,
    this.applied,
    this.appliedAt,
  });

  static const zones = 3;
  static const zoneNames = ['Zona 1', 'Zona 2', 'Zona 3'];

  final List<int>? requested;
  final DateTime? requestedAt;
  final List<int>? applied;
  final DateTime? appliedAt;

  /// Hay una petición que el Arduino aún no confirmó.
  bool get pending => requested != null && !sameLevels(requested, applied);

  static bool validLevels(List<int>? l) =>
      l != null && l.length == zones && l.every((v) => v >= 0 && v <= 100);

  static bool sameLevels(List<int>? a, List<int>? b) {
    if (!validLevels(a) || !validLevels(b)) return false;
    for (var i = 0; i < zones; i++) {
      if (a![i] != b![i]) return false;
    }
    return true;
  }

  static List<int>? _levels(Object? value) {
    if (value is! List) return null;
    final l = [
      for (final v in value)
        if (v is num) v.round(),
    ];
    return l.length == value.length && validLevels(l) ? l : null;
  }

  /// Lee `lighting` y `lightingApplied` del documento del sensor.
  factory LightingState.fromMap(Map<String, dynamic> device) {
    final req = readMap(device['lighting']);
    final app = readMap(device['lightingApplied']);
    return LightingState(
      requested: _levels(req['levels']),
      requestedAt: parseDate(req['updatedAt']),
      applied: _levels(app['levels']),
      appliedAt: parseDate(app['at']),
    );
  }
}

/// Umbrales **orientativos** para mostrar "bajo / moderado / alto". Los
/// configura el adulto que administra la clase; no son límites clínicos ni
/// de salud ocupacional.
class EnvironmentThresholds {
  const EnvironmentThresholds({
    this.tempLowC = 18,
    this.tempHighC = 27,
    this.humidityLowPct = 30,
    this.humidityHighPct = 70,
    this.soundModerate = 40,
    this.soundHigh = 70,
  });

  final double tempLowC;
  final double tempHighC;
  final double humidityLowPct;
  final double humidityHighPct;

  /// Sonido relativo (0–100) a partir del cual se muestra "moderado".
  final double soundModerate;

  /// Sonido relativo (0–100) a partir del cual se muestra "alto".
  final double soundHigh;

  bool get isValid =>
      tempLowC < tempHighC &&
      humidityLowPct < humidityHighPct &&
      soundModerate < soundHigh &&
      soundModerate >= 0 &&
      soundHigh <= 100;

  Map<String, dynamic> toMap() => {
    'tempLowC': tempLowC,
    'tempHighC': tempHighC,
    'humidityLowPct': humidityLowPct,
    'humidityHighPct': humidityHighPct,
    'soundModerate': soundModerate,
    'soundHigh': soundHigh,
  };

  factory EnvironmentThresholds.fromMap(Map<String, dynamic> map) {
    const d = EnvironmentThresholds();
    double v(String k, double fallback) =>
        map[k] is num ? (map[k] as num).toDouble() : fallback;
    final t = EnvironmentThresholds(
      tempLowC: v('tempLowC', d.tempLowC),
      tempHighC: v('tempHighC', d.tempHighC),
      humidityLowPct: v('humidityLowPct', d.humidityLowPct),
      humidityHighPct: v('humidityHighPct', d.humidityHighPct),
      soundModerate: v('soundModerate', d.soundModerate),
      soundHigh: v('soundHigh', d.soundHigh),
    );
    return t.isValid ? t : d;
  }
}

/// Copia de las condiciones del aula guardada en una solicitud (con
/// referencia al resumen del que sale). La hora de la medición es distinta de
/// la hora de la solicitud.
class RequestEnvironment {
  const RequestEnvironment({
    required this.classId,
    required this.entryId,
    required this.measuredAt,
    this.temperatureC,
    this.humidityPct,
    this.soundLevel,
    this.soundPeak,
    this.simulated = false,
  });

  final String classId;
  final String entryId;
  final DateTime measuredAt;
  final double? temperatureC;
  final double? humidityPct;
  final double? soundLevel;
  final double? soundPeak;
  final bool simulated;

  static RequestEnvironment? fromMap(Object? raw) {
    if (raw is! Map) return null;
    final map = Map<String, dynamic>.from(raw);
    double? num_(Object? v) => v is num ? v.toDouble() : null;
    final measured = parseDate(map['measuredAt']);
    if (measured == null) return null;
    return RequestEnvironment(
      classId: readString(map['classId']) ?? '',
      entryId: readString(map['entryId']) ?? '',
      measuredAt: measured,
      temperatureC: num_(map['temperatureC']),
      humidityPct: num_(map['humidityPct']),
      soundLevel: num_(map['soundLevel']),
      soundPeak: num_(map['soundPeak']),
      simulated: map['source'] == 'simulated',
    );
  }
}
