import { isOutdoorSport } from './outdoorSports';
import { activityStatusForClassification, activityTypeFromScheduledSession } from './activityCompletion';
import { primarySessionForDate, type ScheduledSession } from './scheduledSessions';

export function canStartScheduledWorkout(session: ScheduledSession): boolean {
  return session.activityType !== 'rest' && !session.completedActivityId && !session.completionState &&
    (session.status === 'today' || session.status === 'upcoming' || session.status === 'optional' ||
      session.status === 'moved' || session.status === 'replaced');
}

export function scheduledWorkoutSetup(session: ScheduledSession) {
  if (!canStartScheduledWorkout(session) || session.activityType === 'race') return null;
  const params = { scheduledSessionId: session.scheduledSessionId };
  if ((session.richWorkout || session.runWalk) && ['run', 'run_walk', 'walk'].includes(session.activityType)) {
    return { pathname: '/(tabs)/training' as const, params: { ...params, tab: 'active' } };
  }
  if (session.activityType === 'strength' && session.strengthSession) {
    return { pathname: '/(tabs)/strength' as const, params };
  }
  if (session.activityType === 'cycling') {
    return { pathname: '/(tabs)/activity/indoor-ride' as const, params };
  }
  const activityType = activityTypeFromScheduledSession(session);
  if (!isOutdoorSport(activityType)) return null;
  return {
    pathname: '/(tabs)/activity/start' as const,
    params: {
      ...params,
      activityType,
      associatedTrainingBlockId: session.trainingBlockId,
      associatedGoalId: session.goalPlanId,
    },
  };
}

export function scheduledWorkoutStatus(session: ScheduledSession): string {
  const status = session.completionState ? activityStatusForClassification(session.completionState) : session.status;
  switch (status) {
    case 'completed': return session.completedActivityId ? 'Saved in history' : 'Completed';
    case 'partial': return session.completedActivityId ? 'Partial workout saved' : 'Partially completed';
    case 'skipped': return 'Skipped';
    case 'in_progress': return 'In progress';
    case 'missed': return 'Missed';
    case 'moved': return 'Moved';
    case 'replaced': return 'Replaced';
    default: return session.priority === 'optional' ? 'Optional' : 'Planned';
  }
}

export function getTodayTraining(
  sessions: ScheduledSession[],
  removedFromToday: Record<string, true | undefined>,
  today: string,
  selectedSessionId?: string,
) {
  const visible = sessions.filter(session => !removedFromToday[`${today}:${session.scheduledSessionId}`]);
  const available = visible.filter(canStartScheduledWorkout);
  const next = available.find(session => session.scheduledSessionId === selectedSessionId)
    ?? primarySessionForDate(available);
  return { next, sessions: visible, remaining: available.length };
}

export function scheduledWorkoutSummary(session: ScheduledSession): string {
  const { runWalk, strengthSession, durationMinutes } = session;
  const minutes = runWalk?.totalMinutes ?? durationMinutes;
  const duration = Number.isFinite(minutes) && minutes > 0 ? `${minutes} min` : '';
  const structure = runWalk
    ? `${runWalk.rounds} rounds · ${runWalk.runSeconds}s run / ${runWalk.walkSeconds}s walk`
    : strengthSession?.exercises.length
      ? `${strengthSession.exercises.length} exercises`
      : '';
  return [duration, structure].filter(Boolean).join(' · ');
}
