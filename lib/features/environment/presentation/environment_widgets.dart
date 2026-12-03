import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../app/providers.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/formatters.dart';
import '../../../core/widgets/dialogs.dart';
import '../../../models/classroom.dart';
import '../../../models/environment_reading.dart';
import '../application/environment_providers.dart';
import '../domain/environment_status.dart';

/// "Ambiente del aula": temperatura, humedad y sonido relativo de la clase,
/// con la hora de la lectura y su vigencia. Si la clase no tiene sensor no
/// muestra nada (o, con [showWhenEmpty], un aviso breve).
class EnvironmentCard extends ConsumerWidget {
  const EnvironmentCard({
    super.key,
    required this.classroom,
    this.showWhenEmpty = false,
  });

  final Classroom classroom;
  final bool showWhenEmpty;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final device = ref.watch(classSensorProvider(classroom.id)).value;
    if (device == null) {
      if (!showWhenEmpty) return const SizedBox.shrink();
      return const Card(
        key: Key('environment-no-sensor'),
        child: ListTile(
          leading: Icon(Icons.sensors_off_rounded),
          title: Text('Ambiente del aula'),
          subtitle: Text('Esta clase no tiene sensores configurados.'),
        ),
      );
    }
    final reading = ref.watch(classEnvironmentProvider(classroom.id)).value;
    final freshness = ref.watch(
      classEnvironmentFreshnessProvider(classroom.id),
    );
    final t = device.thresholds;
    return Card(
      key: Key('environment-${classroom.id}'),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(Icons.thermostat_rounded, color: AppColors.primary),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Ambiente del aula · ${classroom.name}',
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 16,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            _FreshnessChip(freshness: freshness, reading: reading),
            if (reading?.simulated ?? false)
              const Padding(
                padding: EdgeInsets.only(top: 6),
                child: Text(
                  'DATOS DE PRUEBA (simulados por el puente): no son '
                  'mediciones reales.',
                  key: Key('environment-simulated'),
                  style: TextStyle(
                    color: AppColors.warning,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            if (reading == null)
              const Padding(
                padding: EdgeInsets.only(top: 8),
                child: Text('El sensor todavía no ha enviado lecturas.'),
              )
            else if (reading.status == SensorStatus.disconnected)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  'El Arduino está desconectado del programa puente '
                  '(aviso de ${formatTime(reading.measuredAt)}).',
                ),
              )
            else ...[
              const SizedBox(height: 8),
              _Measure(
                key: const Key('env-temp'),
                label: 'Temperatura',
                value: EnvironmentStatus.format(reading.temperatureC, '°C'),
                level: reading.temperatureC == null
                    ? null
                    : EnvironmentStatus.temperature(reading.temperatureC!, t),
              ),
              _Measure(
                key: const Key('env-humidity'),
                label: 'Humedad',
                value: EnvironmentStatus.format(
                  reading.humidityPct,
                  '%',
                  decimals: 0,
                ),
                level: reading.humidityPct == null
                    ? null
                    : EnvironmentStatus.humidity(reading.humidityPct!, t),
              ),
              _Measure(
                key: const Key('env-sound'),
                label: 'Sonido (relativo, no dB)',
                value: reading.soundLevel == null
                    ? 'Sin dato'
                    : '${reading.soundLevel!.round()} de 100',
                level: reading.soundLevel == null
                    ? null
                    : EnvironmentStatus.sound(reading.soundLevel!, t),
              ),
              const SizedBox(height: 6),
              Text(
                'Medido: ${formatDateTime(reading.measuredAt)}'
                '${reading.receivedAt == null ? '' : ' · recibido ${formatTime(reading.receivedAt!)}'}',
                style: const TextStyle(fontSize: 13, color: AppColors.inkSoft),
              ),
            ],
            const Divider(height: 20),
            _LightingPanel(
              device: device,
              bridgeLive:
                  freshness == EnvironmentFreshness.fresh &&
                  reading?.status != SensorStatus.disconnected,
            ),
            const SizedBox(height: 4),
            const Text(
              'Describe el ambiente del aula; no indica cómo se siente un '
              'niño. Los niveles son orientativos.',
              style: TextStyle(fontSize: 12, color: AppColors.inkSoft),
            ),
          ],
        ),
      ),
    );
  }
}

String _zoneLevel(int v) => v == 0 ? 'apagada' : '$v %';

String lightingSummary(List<int> levels) => [
  for (var i = 0; i < levels.length; i++)
    '${LightingState.zoneNames[i]} ${_zoneLevel(levels[i])}',
].join(' · ');

/// Iluminación del aula (6 LED en 3 zonas). Cualquier docente de la clase
/// la ajusta; el programa puente la lleva al Arduino.
class _LightingPanel extends ConsumerWidget {
  const _LightingPanel({required this.device, required this.bridgeLive});

  final SensorDevice device;

  /// El puente publicó hace poco con el Arduino conectado.
  final bool bridgeLive;

  Future<void> _adjust(BuildContext context, WidgetRef ref) async {
    final l = device.lighting;
    final levels = [
      ...(l.requested ?? l.applied ?? const [0, 0, 0]),
    ];
    final result = await showDialog<List<int>>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setState) => AlertDialog(
          title: const Text('Iluminación del aula'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Seis luces en tres zonas de dos. Se aplica cuando el '
                  'programa puente la recoge (unos segundos).',
                  style: TextStyle(fontSize: 13),
                ),
                for (var i = 0; i < LightingState.zones; i++) ...[
                  const SizedBox(height: 8),
                  Text(
                    '${LightingState.zoneNames[i]}: ${_zoneLevel(levels[i])}',
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  Slider(
                    key: Key('light-zone-$i'),
                    value: levels[i].toDouble(),
                    max: 100,
                    divisions: 10,
                    label: _zoneLevel(levels[i]),
                    semanticFormatterCallback: (v) =>
                        '${LightingState.zoneNames[i]}: ${_zoneLevel(v.round())}',
                    onChanged: (v) => setState(() => levels[i] = v.round()),
                  ),
                ],
                Wrap(
                  spacing: 8,
                  children: [
                    for (final (key, label, v) in const [
                      ('light-off', 'Apagar todo', 0),
                      ('light-half', 'Todo al 50 %', 50),
                      ('light-full', 'Todo al 100 %', 100),
                    ])
                      OutlinedButton(
                        key: Key(key),
                        onPressed: () =>
                            setState(() => levels.setAll(0, [v, v, v])),
                        child: Text(label),
                      ),
                  ],
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancelar'),
            ),
            FilledButton(
              key: const Key('light-save'),
              onPressed: () => Navigator.pop(context, levels),
              child: const Text('Aplicar'),
            ),
          ],
        ),
      ),
    );
    if (result == null || !context.mounted) return;
    final user = ref.read(currentUserProvider);
    if (user == null) return;
    await runGuarded(
      context,
      () => ref
          .read(environmentRepositoryProvider)
          .setLighting(device: device, levels: result, actor: user),
      success: 'Iluminación enviada al aula.',
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = device.lighting;
    final String status;
    if (l.pending) {
      status =
          'Enviando al aula: ${lightingSummary(l.requested!)}'
          '${l.requestedAt == null ? '' : ' (pedida a las ${formatTime(l.requestedAt!)})'}.'
          '${bridgeLive ? '' : ' El puente o el Arduino no están conectados: se aplicará al reconectar.'}';
    } else if (l.applied != null) {
      status =
          'Aplicada: ${lightingSummary(l.applied!)}'
          '${l.appliedAt == null ? '' : ' (a las ${formatTime(l.appliedAt!)})'}.';
    } else {
      status = 'Sin ajustar.';
    }
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(
          l.pending ? Icons.hourglass_top_rounded : Icons.lightbulb_rounded,
          color: AppColors.primary,
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Iluminación',
                style: TextStyle(fontWeight: FontWeight.w600),
              ),
              Text(
                status,
                key: const Key('light-status'),
                style: const TextStyle(fontSize: 13),
              ),
            ],
          ),
        ),
        TextButton(
          key: const Key('light-adjust'),
          onPressed: device.enabled ? () => _adjust(context, ref) : null,
          child: const Text('Ajustar'),
        ),
      ],
    );
  }
}

class _FreshnessChip extends StatelessWidget {
  const _FreshnessChip({required this.freshness, required this.reading});

  final EnvironmentFreshness freshness;
  final EnvironmentReading? reading;

  @override
  Widget build(BuildContext context) {
    final (icon, color) = switch (freshness) {
      EnvironmentFreshness.fresh => (
        Icons.check_circle_rounded,
        AppColors.success,
      ),
      EnvironmentFreshness.stale => (
        Icons.history_toggle_off_rounded,
        AppColors.warning,
      ),
      EnvironmentFreshness.noData => (
        Icons.sensors_off_rounded,
        AppColors.inkSoft,
      ),
      EnvironmentFreshness.offline => (
        Icons.cloud_off_rounded,
        AppColors.inkSoft,
      ),
    };
    final r = reading;
    final detail = switch (freshness) {
      EnvironmentFreshness.stale when r != null =>
        ' · última lectura ${formatDateTime(r.receivedAt ?? r.measuredAt)}',
      EnvironmentFreshness.offline => ' · este teléfono no tiene internet',
      _ => '',
    };
    return Semantics(
      liveRegion: true,
      child: Row(
        children: [
          Icon(icon, size: 18, color: color),
          const SizedBox(width: 6),
          Flexible(
            child: Text(
              '${freshness.label}$detail',
              key: const Key('environment-freshness'),
              style: TextStyle(fontWeight: FontWeight.w700, color: color),
            ),
          ),
        ],
      ),
    );
  }
}

class _Measure extends StatelessWidget {
  const _Measure({
    super.key,
    required this.label,
    required this.value,
    this.level,
  });

  final String label;
  final String value;
  final EnvLevel? level;

  @override
  Widget build(BuildContext context) {
    final color = switch (level) {
      EnvLevel.high => AppColors.urgent,
      EnvLevel.moderate || EnvLevel.low => AppColors.warning,
      _ => AppColors.success,
    };
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        children: [
          Expanded(child: Text(label)),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w700)),
          if (level != null) ...[
            const SizedBox(width: 8),
            // El color acompaña al texto, nunca lo sustituye.
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
              decoration: BoxDecoration(
                color: color.withValues(alpha: 0.14),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Text(
                level!.label,
                style: TextStyle(
                  color: color,
                  fontWeight: FontWeight.w700,
                  fontSize: 13,
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

/// En el detalle de la clase: vincular el sensor (código que muestra el
/// programa puente), ajustar umbrales y desvincular. Solo quien administra
/// la clase; las reglas lo comprueban en el servidor.
class SensorSettingsSection extends ConsumerWidget {
  const SensorSettingsSection({
    super.key,
    required this.classroom,
    required this.canManage,
  });

  final Classroom classroom;
  final bool canManage;

  Future<void> _claim(BuildContext context, WidgetRef ref) async {
    final chosen = await showDialog<(AvailableSensor, String)>(
      context: context,
      builder: (context) => _ChooseSensorDialog(classroom: classroom),
    );
    if (chosen == null || !context.mounted) return;
    final user = ref.read(currentUserProvider);
    if (user == null) return;
    await runGuarded(
      context,
      () => ref
          .read(environmentRepositoryProvider)
          .claimDevice(
            classId: classroom.id,
            sensor: chosen.$1,
            name: chosen.$2,
            actor: user,
          ),
      success: 'Sensor vinculado con ${classroom.name}.',
    );
  }

  Future<void> _thresholds(
    BuildContext context,
    WidgetRef ref,
    SensorDevice d,
  ) async {
    final t = d.thresholds;
    final fields = {
      'tempLowC': TextEditingController(text: '${t.tempLowC}'),
      'tempHighC': TextEditingController(text: '${t.tempHighC}'),
      'humidityLowPct': TextEditingController(text: '${t.humidityLowPct}'),
      'humidityHighPct': TextEditingController(text: '${t.humidityHighPct}'),
      'soundModerate': TextEditingController(text: '${t.soundModerate}'),
      'soundHigh': TextEditingController(text: '${t.soundHigh}'),
    };
    const labels = {
      'tempLowC': 'Temperatura baja por debajo de (°C)',
      'tempHighC': 'Temperatura alta por encima de (°C)',
      'humidityLowPct': 'Humedad baja por debajo de (%)',
      'humidityHighPct': 'Humedad alta por encima de (%)',
      'soundModerate': 'Sonido moderado desde (0–100)',
      'soundHigh': 'Sonido alto desde (0–100)',
    };
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Umbrales orientativos'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text(
                'Solo cambian cómo se describe el ambiente (bajo, moderado, '
                'alto). No son límites clínicos.',
                style: TextStyle(fontSize: 13),
              ),
              for (final e in fields.entries)
                TextField(
                  controller: e.value,
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  decoration: InputDecoration(labelText: labels[e.key]),
                ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancelar'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Guardar'),
          ),
        ],
      ),
    );
    if (ok != true || !context.mounted) return;
    final values = {
      for (final e in fields.entries)
        e.key: double.tryParse(e.value.text.replaceAll(',', '.')),
    };
    final next = EnvironmentThresholds.fromMap(values);
    final complete = values.values.every((v) => v != null);
    await runGuarded(context, () async {
      if (!complete ||
          !EnvironmentThresholds(
            tempLowC: values['tempLowC']!,
            tempHighC: values['tempHighC']!,
            humidityLowPct: values['humidityLowPct']!,
            humidityHighPct: values['humidityHighPct']!,
            soundModerate: values['soundModerate']!,
            soundHigh: values['soundHigh']!,
          ).isValid) {
        throw const FormatException(
          'Revisa los umbrales: cada mínimo debe ser menor que el máximo y el '
          'sonido debe estar entre 0 y 100.',
        );
      }
      await ref.read(environmentRepositoryProvider).updateThresholds(d, next);
    }, success: 'Umbrales guardados.');
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final device = ref.watch(classSensorProvider(classroom.id)).value;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        EnvironmentCard(classroom: classroom, showWhenEmpty: true),
        if (canManage)
          Wrap(
            spacing: 8,
            children: [
              if (device == null)
                TextButton.icon(
                  key: const Key('sensor-add'),
                  onPressed: () => _claim(context, ref),
                  icon: const Icon(Icons.sensors_rounded),
                  label: const Text('Vincular sensor'),
                )
              else ...[
                TextButton.icon(
                  onPressed: () => _thresholds(context, ref, device),
                  icon: const Icon(Icons.tune_rounded),
                  label: const Text('Umbrales'),
                ),
                TextButton.icon(
                  key: const Key('sensor-remove'),
                  onPressed: () async {
                    final yes = await showConfirmDialog(
                      context,
                      title: 'Desvincular sensor',
                      message:
                          'El puente dejará de publicar en esta clase. El '
                          'historial se conserva hasta su limpieza automática.',
                      confirmLabel: 'Desvincular',
                    );
                    if (yes && context.mounted) {
                      await runGuarded(
                        context,
                        () => ref
                            .read(environmentRepositoryProvider)
                            .removeDevice(device),
                        success: 'Sensor desvinculado.',
                      );
                    }
                  },
                  icon: const Icon(Icons.link_off_rounded),
                  label: const Text('Desvincular'),
                ),
              ],
            ],
          ),
      ],
    );
  }
}

/// Contexto ambiental guardado con una solicitud.
/// Lista de sensores disponibles (programas puente encendidos y sin clase).
/// La docente elige uno; no hace falta escribir ningún código.
class _ChooseSensorDialog extends ConsumerStatefulWidget {
  const _ChooseSensorDialog({required this.classroom});

  final Classroom classroom;

  @override
  ConsumerState<_ChooseSensorDialog> createState() =>
      _ChooseSensorDialogState();
}

class _ChooseSensorDialogState extends ConsumerState<_ChooseSensorDialog> {
  AvailableSensor? _selected;
  late final _name = TextEditingController(
    text: 'Sensor de ${widget.classroom.name}',
  );

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final sensors = ref.watch(availableSensorsProvider);
    final list = sensors.value ?? const <AvailableSensor>[];
    return AlertDialog(
      title: const Text('Vincular sensor'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Elige la computadora del aula que tiene el Arduino conectado. '
              'Aparece aquí cuando el programa puente está en marcha.',
            ),
            const SizedBox(height: 8),
            if (sensors.isLoading && list.isEmpty)
              const Padding(
                padding: EdgeInsets.all(12),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (list.isEmpty)
              const Padding(
                key: Key('sensor-none-available'),
                padding: EdgeInsets.symmetric(vertical: 8),
                child: Text(
                  'No hay sensores disponibles. Abre el programa puente en la '
                  'computadora del aula (node puente.mjs ejecutar) y espera '
                  'unos segundos.',
                  style: TextStyle(color: AppColors.inkSoft),
                ),
              )
            else
              RadioGroup<String>(
                groupValue: _selected?.bridgeUid,
                onChanged: (v) => setState(
                  () => _selected = list.firstWhere((s) => s.bridgeUid == v),
                ),
                child: Column(
                  children: [
                    for (final s in list)
                      RadioListTile<String>(
                        key: Key('sensor-option-${s.bridgeUid}'),
                        value: s.bridgeUid,
                        title: Text(s.label),
                        subtitle: s.announcedAt == null
                            ? null
                            : Text(
                                'Conectado a las ${formatTime(s.announcedAt!)}',
                              ),
                        secondary: const Icon(Icons.sensors_rounded),
                        contentPadding: EdgeInsets.zero,
                      ),
                  ],
                ),
              ),
            TextField(
              key: const Key('sensor-name'),
              controller: _name,
              maxLength: 40,
              decoration: const InputDecoration(
                labelText: 'Nombre del sensor en Mi Voz',
              ),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancelar'),
        ),
        FilledButton(
          key: const Key('sensor-claim'),
          onPressed: _selected == null
              ? null
              : () => Navigator.pop(context, (_selected!, _name.text)),
          child: const Text('Vincular'),
        ),
      ],
    );
  }
}

class RequestEnvironmentCard extends StatelessWidget {
  const RequestEnvironmentCard({
    super.key,
    required this.environment,
    required this.requestTime,
  });

  final RequestEnvironment? environment;
  final DateTime requestTime;

  @override
  Widget build(BuildContext context) {
    final e = environment;
    return Card(
      key: const Key('request-environment'),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Contexto ambiental del aula',
              style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16),
            ),
            const SizedBox(height: 6),
            if (e == null)
              const Text('Sin datos ambientales disponibles.')
            else ...[
              if (e.simulated)
                const Text(
                  'DATOS DE PRUEBA (simulados), no reales.',
                  style: TextStyle(
                    color: AppColors.warning,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              Text(
                'Temperatura: ${EnvironmentStatus.format(e.temperatureC, '°C')}',
              ),
              Text(
                'Humedad: ${EnvironmentStatus.format(e.humidityPct, '%', decimals: 0)}',
              ),
              Text(
                'Sonido relativo: ${e.soundLevel == null ? 'Sin dato' : '${e.soundLevel!.round()} de 100'}'
                '${e.soundPeak == null ? '' : ' (máximo ${e.soundPeak!.round()})'}',
              ),
              const SizedBox(height: 4),
              Text(
                'Medido a las ${formatTime(e.measuredAt)}; solicitud a las '
                '${formatTime(requestTime)}.',
                style: const TextStyle(fontSize: 13, color: AppColors.inkSoft),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
