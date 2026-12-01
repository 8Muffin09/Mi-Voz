import '../../../models/environment_reading.dart';

/// Vigencia de los datos del aula. Se distingue cada caso: nunca se muestran
/// ceros ni datos inventados en lugar de una medición faltante.
enum EnvironmentFreshness {
  /// Lectura recibida hace poco.
  fresh('Datos recientes'),

  /// Hay lectura, pero el puente dejó de publicar hace rato.
  stale('Datos desactualizados'),

  /// La clase tiene sensor asignado pero aún no llegó ninguna lectura.
  noData('Sensor sin datos'),

  /// Este teléfono no tiene internet: no se puede saber el estado actual.
  offline('Sin conexión');

  const EnvironmentFreshness(this.label);
  final String label;
}

/// Nivel orientativo para mostrar con texto (y color de apoyo).
enum EnvLevel {
  low('Bajo'),
  normal('Dentro del rango'),
  moderate('Moderado'),
  high('Alto');

  const EnvLevel(this.label);
  final String label;
}

class EnvironmentStatus {
  const EnvironmentStatus._();

  /// Más de este tiempo sin publicar = desactualizado. El puente publica
  /// por defecto cada 60 s; se dan 3 intervalos más 1 min de margen.
  static const staleAfter = Duration(minutes: 5);

  /// Para guardar el contexto de una solicitud: resumen medido entre 15 min
  /// antes y 5 min después de que el servidor recibió la solicitud (lo mismo
  /// que comprueban las reglas).
  static const contextBefore = Duration(minutes: 15);
  static const contextAfter = Duration(minutes: 5);

  static EnvironmentFreshness freshness(
    EnvironmentReading? reading, {
    required bool online,
    DateTime? now,
  }) {
    if (!online) return EnvironmentFreshness.offline;
    if (reading == null) return EnvironmentFreshness.noData;
    // Se usa la hora del servidor al recibirla; si aún no llega (escritura
    // local pendiente), la de la medición.
    final at = reading.receivedAt ?? reading.measuredAt;
    final age = (now ?? DateTime.now()).difference(at);
    return age > staleAfter
        ? EnvironmentFreshness.stale
        : EnvironmentFreshness.fresh;
  }

  static EnvLevel temperature(double c, EnvironmentThresholds t) =>
      c < t.tempLowC
      ? EnvLevel.low
      : c > t.tempHighC
      ? EnvLevel.high
      : EnvLevel.normal;

  static EnvLevel humidity(double pct, EnvironmentThresholds t) =>
      pct < t.humidityLowPct
      ? EnvLevel.low
      : pct > t.humidityHighPct
      ? EnvLevel.high
      : EnvLevel.normal;

  static EnvLevel sound(double level, EnvironmentThresholds t) =>
      level >= t.soundHigh
      ? EnvLevel.high
      : level >= t.soundModerate
      ? EnvLevel.moderate
      : EnvLevel.low;

  /// Texto de una magnitud que puede faltar ("Sin dato", nunca "0").
  static String format(double? value, String unit, {int decimals = 1}) =>
      value == null ? 'Sin dato' : '${value.toStringAsFixed(decimals)} $unit';
}
