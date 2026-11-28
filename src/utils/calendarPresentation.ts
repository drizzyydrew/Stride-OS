import type { ScheduledSession } from './scheduledSessions';

type Entry = { type: string; completed?: boolean; missed?: boolean; status?: string };

export type ScheduledWeekProgress = {
  completed: number;
  due: number;
  planned: number;
};

export function scheduledWeekProgress(sessions: readonly ScheduledSession[], today: string): ScheduledWeekProgress {
  const counted = new Set<string>();
  const progress = { completed: 0, due: 0, planned: 0 };
  for (const session of sessions) {
    if (session.priority === 'optional' || session.activityType === 'rest' || session.activityType === 'race'
      || counted.has(session.scheduledSessionId)) continue;
    counted.add(session.scheduledSessionId);
    const completed = session.status === 'completed'
      && session.completionState !== 'partial' && session.completionState !== 'stopped_early'
      && session.completionState !== 'skipped';
    progress.planned += 1;
    if (completed) progress.completed += 1;
    if (session.date <= today || completed) progress.due += 1;
  }
  return progress;
}

export type CalendarStatus = 'empty'|'rest'|'planned'|'completed'|'missed'|'partial';
/** Today/phase/race describe context, never override completion status. */
export function calendarDayStatus(entries: Entry[], beforeStart:boolean, past:boolean): CalendarStatus {
  if(beforeStart) return 'empty';
  if(!entries.length) return 'rest';
  const completed=entries.filter(e=>e.completed && e.status !== 'partial').length;
  if(completed===entries.length) return 'completed';
  if(completed>0 || entries.some(e=>e.status === 'partial')) return 'partial';
  if(entries.some(e=>e.missed)||past) return 'missed';
  return 'planned';
}
export const CALENDAR_STATUS_LABEL:Record<CalendarStatus,string>={empty:'Not started',rest:'Rest',planned:'Planned',completed:'Completed',missed:'Missed',partial:'Partly completed'};
export function calendarActivityIcon(type:string): 'barbell-outline'|'walk-outline'|'bicycle-outline'|'water-outline'|'flag-outline'|'snow-outline'|'trail-sign-outline'|'fitness-outline'|'footsteps-outline' {
  if(type==='strength') return 'barbell-outline';
  if(type==='race') return 'flag-outline';
  if(type==='walk') return 'walk-outline';
  if(type==='cycling') return 'bicycle-outline';
  if(type==='swimming') return 'water-outline';
  if(['skiing','downhill_skiing','snowboarding','cross_country_skiing'].includes(type)) return 'snow-outline';
  if(['hiking','mountaineering'].includes(type)) return 'trail-sign-outline';
  if(['run','run_walk'].includes(type)) return 'footsteps-outline';
  return 'fitness-outline';
}
