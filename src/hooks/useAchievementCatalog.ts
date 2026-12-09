import { useMemo } from 'react';
import { useScheduledSessions } from './useScheduledSessions';
import { useWeekPlan } from './useWeekPlan';
import { useAchievementEvidence } from './useAchievementEvidence';
import { eligibleAchievementRacePrs } from '../utils/achievementEligibility';
import { useAssessmentStore } from '../store/assessmentStore';
import { useActiveProfile } from '../store/profileStore';
import { useReadinessStore } from '../store/readinessStore';
import { useSettingsStore } from '../store/settingsStore';
import { evaluateAchievementSystem } from '../utils/achievementSystem';

export function useAchievementCatalog() {
  const { activities, awarded, eligibleSince } = useAchievementEvidence();
  const profile = useActiveProfile();
  const isPrimaryAthlete = profile?.athleteId === 'athlete_default';
  const racePRs = useMemo(() => isPrimaryAthlete
    ? eligibleAchievementRacePrs(profile?.racePRs ?? [], eligibleSince, activities) : [],
  [isPrimaryAthlete, profile?.racePRs, eligibleSince, activities]);
  const visibleAwards = useMemo(
    () => isPrimaryAthlete ? awarded : awarded.filter(item => !item.id.startsWith('race_pr_')),
    [awarded, isPrimaryAthlete],
  );
  const units = useSettingsStore(state => state.units);
  const readinessHistory = useReadinessStore(state => state.history);
  const assessmentResults = useAssessmentStore(state => state.results);
  const weekPlan = useWeekPlan();
  const { weekSessions } = useScheduledSessions(weekPlan);
  const achievements = useMemo(() => evaluateAchievementSystem({
    activities,
    awarded: visibleAwards,
    racePRs,
    units,
    scheduledSessions: weekSessions,
    readinessHistory,
    assessmentResults,
  }), [activities, assessmentResults, visibleAwards, racePRs, readinessHistory, units, weekSessions]);

  return { achievements, activities, units, visibleAwards, weekSessions };
}
