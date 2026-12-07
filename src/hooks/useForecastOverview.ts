import { useMemo } from 'react';

import { useActivityStore } from '../store/activityStore';
import { useReadinessStore } from '../store/readinessStore';
import { useRecalculationStore } from '../store/recalculationStore';
import { buildForecastReports, forecastDaysToRace } from '../utils/forecastPresentation';
import type { WeekPlan } from '../utils/trainingEngine';
import { buildTrainingOutlook } from '../utils/trainingOutlook';
import { trainingDay } from '../utils/trainingRewards';
import type { PlanTimeline } from './usePlanTimeline';

export function useForecastOverview(metadata: WeekPlan['metadata'], timeline: PlanTimeline, now: number) {
  const activities = useActivityStore(s => s.activities);
  const checkIn = useReadinessStore(s => s.todayReadiness);
  const decisionSnapshot = useRecalculationStore(s => s.decisionSnapshot);
  const today = trainingDay(now).date;
  const todayCheckIn = checkIn?.date === today ? checkIn : null;
  const raceDate = timeline.trainingMode === 'structured' && timeline.macroPlan?.targetRaceId
    ? timeline.races.find(race => race.id === timeline.macroPlan?.targetRaceId)?.date
    : undefined;
  const { currentWeek, trainingPhase, focus } = metadata;

  return useMemo(() => {
    const daysToRace = forecastDaysToRace(today, raceDate);
    const outlook = buildTrainingOutlook({
      activities, currentWeek, trainingPhase, focus, now,
      weeksToRace: daysToRace == null ? undefined : Math.ceil(daysToRace / 7),
      readinessLabel: todayCheckIn?.details.label,
      readinessScore: todayCheckIn?.score,
      decisionSnapshot,
    });
    const reports = buildForecastReports(outlook, {
      today, raceDate, trainingPhase, decisionSnapshot, readinessScore: todayCheckIn?.score,
    });
    return { outlook, reports };
  }, [activities, currentWeek, trainingPhase, focus, now, today, todayCheckIn, raceDate, decisionSnapshot]);
}
