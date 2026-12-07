import { useOutdoorTelemetry } from '../../hooks/useOutdoorTelemetry';
import { useActiveRunStore } from '../../store/activeRunStore';
import { useIntegrationsStore } from '../../store/integrationsStore';
import { useActiveActivityStore } from '../../store/activeActivityStore';
import { useActiveIndoorRideStore } from '../../store/activeIndoorRideStore';
import { useActiveStrengthSessionStore } from '../../store/activeStrengthSessionStore';

/** Mount once at app root so navigating away does not stop collection. */
export default function RunTelemetryBridge() {
  const run = useActiveRunStore();
  const healthKitEnabled = useIntegrationsStore(state => state.healthKitEnabled);
  useOutdoorTelemetry({
    workoutInstanceId: run.workoutInstanceId, startedAt: run.startTime,
    activityType: 'running', isActive: run.isActive, isPaused: run.isPaused,
    healthKitEnabled, onSamples: run.appendTelemetry,
  });
  return <><OutdoorTelemetryBridge /><StrengthTelemetryBridge /><IndoorRideTelemetryBridge /></>;
}

function OutdoorTelemetryBridge() {
  const activity = useActiveActivityStore();
  const healthKitEnabled = useIntegrationsStore(state => state.healthKitEnabled);
  useOutdoorTelemetry({
    workoutInstanceId: activity.workoutInstanceId, startedAt: activity.startedAt,
    activityType: activity.activityType, isActive: activity.isActive, isPaused: activity.isPaused,
    healthKitEnabled, onSamples: activity.appendTelemetry,
  });
  return null;
}

function StrengthTelemetryBridge() {
  const session = useActiveStrengthSessionStore(state => state.session);
  const healthKitEnabled = useIntegrationsStore(state => state.healthKitEnabled);
  useOutdoorTelemetry({
    workoutInstanceId: session?.workoutInstanceId ?? null, startedAt: session?.startedAt ?? null,
    activityType: 'strength', isActive: !!session, isPaused: session?.status === 'paused',
    healthKitEnabled,
    onSamples: (id, update) => useActiveStrengthSessionStore.getState().appendHeartRate(id, update.rawHeartRateSamples ?? []),
  });
  return null;
}

function IndoorRideTelemetryBridge() {
  const ride = useActiveIndoorRideStore();
  const healthKitEnabled = useIntegrationsStore(state => state.healthKitEnabled);
  useOutdoorTelemetry({
    workoutInstanceId: ride.workoutInstanceId, startedAt: ride.startedAt, activityType: 'indoor_cycling',
    isActive: ride.isActive, isPaused: ride.isPaused, healthKitEnabled,
    onSamples: (id, update) => useActiveIndoorRideStore.getState().appendHeartRate(id, update.rawHeartRateSamples ?? []),
  });
  return null;
}
