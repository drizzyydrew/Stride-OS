// ─── Onboarding Complete ────────────────────────────────────────────────────────
//
// Final onboarding step. Confirms identity choices, then initializes the athlete profile
// with all data gathered across steps 1–8. Generates baseline calibration and
// navigates to the main dashboard.

import OnboardingProgress from '../../src/components/onboarding/OnboardingProgress';
import { ONBOARDING_TOTAL_STEPS } from '../../src/store/onboardingStore';
import { trainingGoalBlend } from '../../src/utils/trainingGoals';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Button from '../../src/components/ui/Button';
import { profileAge } from '../../src/utils/profileMeasurements';
import { useCallback, useEffect, useRef, useState } from 'react';
import FinishCelebration from '../../src/components/onboarding/FinishCelebration';
import { captureOwnerLease, ownerLeaseIsCurrent } from '../../src/lib/localDataOwner';
import { saveOnboardingIdentity } from '../../src/lib/profileIdentityEditing';
import { onboardingIdentityForCompletion } from '../../src/utils/onboardingIdentity';
import { getProfileIdentity } from '../../src/utils/profileIdentity';
import { getProAccess, proMembershipEnabled } from '../../src/lib/pro-access';
import { onboardingTrainingChoice } from '../../src/utils/pro-access';
import { useProAccess } from '../../src/hooks/useProAccess';

import { useOnboardingStore }    from '../../src/store/onboardingStore';
import { useProfileStore }       from '../../src/store/profileStore';
import { useAthleteStore }       from '../../src/store/athleteStore';
import { useTrainingPlanStore, saveTrainingPlanChoice } from '../../src/store/trainingPlanStore';
import { toYMD }                 from '../../src/utils/calendarEngine';
import { todayDateOnly }         from '../../src/utils/dateOnly';
import { vdotFromRacePR, estimateHRMax } from '../../src/utils/calibrationEngine';
import { buildGoalRaceLabel } from '../../src/utils/goalRaceEngine';
import { colors }  from '../../src/theme/colors';
import { spacing } from '../../src/theme/spacing';
import { FontSize, FontWeight, Radius } from '../../src/theme/tokens';
import type { RacePR } from '../../src/types/athlete';
import type { StandardDistance } from '../../src/types/athlete';

// ─── Distance lookup ──────────────────────────────────────────────────────────

const DISTANCE_METERS: Record<StandardDistance, number> = {
  marathon:      42195,
  half_marathon: 21097.5,
  '10k':         10000,
  '5k':          5000,
  '1_mile':      1609.344,
  '800m':        800,
};

const DISTANCE_LABELS: Record<StandardDistance, string> = {
  marathon:      'Marathon',
  half_marathon: 'Half Marathon',
  '10k':         '10K',
  '5k':          '5K',
  '1_mile':      '1 Mile',
  '800m':        '800m',
};

// ─── VO2 estimate heuristic (no PR) ──────────────────────────────────────────

function estimateVdotFromProfile(weeklyMiles: number, yearsRunning: number): number {
  let base: number;
  if      (weeklyMiles >= 50) base = 46;
  else if (weeklyMiles >= 40) base = 43;
  else if (weeklyMiles >= 30) base = 40;
  else if (weeklyMiles >= 20) base = 37;
  else if (weeklyMiles >= 10) base = 33;
  else                        base = 30;

  const yearBonus = Math.min(yearsRunning, 5);
  return Math.round(base + yearBonus);
}

// ─── Summary row ─────────────────────────────────────────────────────────────

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.summaryRow}>
      <Text style={s.summaryLabel}>{label}</Text>
      <Text style={s.summaryValue}>{value}</Text>
    </View>
  );
}

// ─── Screen ──────────────────────────────────────────────────────────────────

const GOAL_LABELS: Record<string, string> = {
  marathon:          'Marathon',
  half_marathon:     'Half Marathon',
  '10k':             '10K',
  '5k':              '5K',
  general_fitness:   'General Fitness',
  health:            'Health & Wellness',
  return_to_running: 'Return to Running',
};

const STYLE_LABELS: Record<string, string> = {
  polarized:  'Polarized',
  threshold:  'Threshold',
  mixed:      'Mixed',
  base_only:  'Aerobic Base',
};

const STRENGTH_LABELS: Record<string, string> = {
  none:         'None',
  beginner:     'Beginner',
  intermediate: 'Intermediate',
  advanced:     'Advanced',
};

export default function CompleteScreen() {
  const { entry } = useLocalSearchParams<{ entry?: string }>();
  const quickStart = entry === 'track';
  const pro = useProAccess();
  const { data, completeOnboarding } = useOnboardingStore();
  const {
    initDefaultProfile,
    updateProfile,
    addRacePR,
    recalibrate,
    activeAthleteId,
  } = useProfileStore();
  const {
    setGoalRace,
    setWeeklyMileage: setAthleteWeeklyMileage,
    setAthleteName,
  } = useAthleteStore();
  const {
    setGoalType, setProgramStartDate, addRace, races,
  } = useTrainingPlanStore();

  const [lease] = useState(() => captureOwnerLease());
  const [initialAthleteId] = useState(activeAthleteId);
  const buildingRef = useRef(false);
  const [error, setError] = useState('');
  const [building, setBuilding] = useState(false);
  const [showFinish, setShowFinish] = useState(false);
  const entered = useRef(false);
  const enterApp = useCallback(() => {
    if (entered.current || !ownerLeaseIsCurrent(lease)) return;
    entered.current = true;
    router.replace(quickStart ? '/(tabs)/activity/start' : '/(tabs)/dashboard');
  }, [lease, quickStart]);
  useEffect(() => () => {
    if (ownerLeaseIsCurrent(lease) && useOnboardingStore.getState().celebrating) useOnboardingStore.setState({ celebrating: false });
  }, [lease]);

  async function finishSetup() {
    useOnboardingStore.setState({ celebrating: true });
    try {
      await completeOnboarding();
      if (ownerLeaseIsCurrent(lease)) setShowFinish(true);
    } catch (error) {
      if (ownerLeaseIsCurrent(lease)) useOnboardingStore.setState({ celebrating: false, onboardingComplete: false });
      throw error;
    }
  }

  const hasPR      = data.hasPR && data.prDistance !== null && data.prTimeSeconds > 0;
  const vdotCalc   = hasPR && data.prDistance
    ? vdotFromRacePR(DISTANCE_METERS[data.prDistance], data.prTimeSeconds)
    : null;
  const vdotFinal  = vdotCalc ?? estimateVdotFromProfile(data.weeklyMileage, data.yearsRunning);
  const resolvedAge = profileAge(data);
  const hrMaxEst   = resolvedAge > 0 ? estimateHRMax(resolvedAge) : null;
  const identity = onboardingIdentityForCompletion(data, useProfileStore.getState().getActiveProfile());
  const displayName = identity.ok ? getProfileIdentity(identity.patch).primaryLabel : 'Athlete';

  function formatTime(sec: number): string {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  async function handleBuild() {
    if (buildingRef.current) return;
    const currentLease = lease ?? captureOwnerLease();
    const current = () => ownerLeaseIsCurrent(currentLease)
      && useProfileStore.getState().activeAthleteId === initialAthleteId;
    if (!current()) {
      setError('Your account or active profile changed. Reopen setup before building your training system.'); return;
    }
    if (!identity.ok) { setError(identity.error); return; }
    buildingRef.current = true;
    setBuilding(true); setError('');
    try {
      // 1. Save identity without switching or mirroring a secondary athlete.
      const saved = await saveOnboardingIdentity(identity.patch, initialAthleteId, {
        ownerIsCurrent: current,
        activeAthleteId: () => useProfileStore.getState().activeAthleteId,
        activeProfile: () => useProfileStore.getState().getActiveProfile(),
        seedDefault: () => initDefaultProfile(displayName, vdotFinal),
        writeProfile: (id, patch) => updateProfile(id, patch),
        writeLegacyNames: [name => useOnboardingStore.getState().updateData({ name }),
          name => setAthleteName(name || 'Athlete')],
      });
      if (saved.status !== 'saved') { setError(saved.message); return; }
      const target = saved.target;
      if (!current() || useProfileStore.getState().getActiveProfile()?.createdAt !== target.createdAt) { setError('Your active profile changed. Reopen setup.'); return; }
      if (quickStart) {
        if (!useTrainingPlanStore.getState().initialized) {
          await saveTrainingPlanChoice(currentLease!, { open: true }, current);
        }
        if (!current()) return;
        await finishSetup();
        return;
      }

      // 2. Populate all onboarding fields on the same captured athlete.
      await updateProfile(target.athleteId, {
        age:                   resolvedAge,
        dateOfBirth:           data.dateOfBirth,
        sex:                   data.sex,
        heightCm:              data.heightCm,
        weightKg:              data.weightKg,
        weightProvenance:      data.weightProvenance ?? null,
        hrResting:             data.hrResting,
        hrMax:                 hrMaxEst,
        hrMaxManual:           false,
        trainingAgeYears:      data.yearsRunning,
        availableDays:         data.availableDays,
        runDays:               data.runDays,
        liftDays:              data.liftDays,
        targetSessions:        data.targetSessions,
        vo2Estimate:           vdotFinal,
        vdot:                  vdotFinal,
      });

      if (!current() || useProfileStore.getState().getActiveProfile()?.createdAt !== target.createdAt) {
        setError('Your account or active profile changed. Reopen setup before continuing.'); return;
      }

      // 3. Record race PR if provided
      if (hasPR && data.prDistance) {
        const pr: RacePR = {
          id:             `pr_onboarding_${Date.now()}`,
          distanceKey:    data.prDistance,
          distanceLabel:  DISTANCE_LABELS[data.prDistance],
          distanceMeters: DISTANCE_METERS[data.prDistance],
          timeSeconds:    data.prTimeSeconds,
          date:           data.prDate || todayDateOnly(),
          official:       false,
        };
        addRacePR(activeAthleteId, pr);
      }

      // 4. Run initial calibration with conservative defaults (no workout history yet)
      recalibrate({
        weeklyMileage:        data.weeklyMileage,
        currentPhase:         'base',
        recentWorkoutCount:   0,
        lastWorkoutDaysAgo:   7,
        currentFatigueScore:  30,
        currentRecoveryScore: 70,
      });

      // 5. Wire onboarding data to athleteStore (goal race + mileage + name)
      const goalRaceStr = data.goalType === 'get_faster' ? data.goalRaceLabel.trim() || 'Get faster' : buildGoalRaceLabel(
        data.primaryGoal,
        data.goalRaceLabel,
        data.prDistance,
        data.prTimeSeconds,
      );
      setGoalRace(goalRaceStr);
      setAthleteWeeklyMileage(data.weeklyMileage);
      // Identity mirrors were saved with the original profile's owner checks above.

      // Existing and migrated plans are never replaced by onboarding or a
      // membership check. A new free account starts in open training; all of
      // its setup choices remain saved for a later personalized goal.
      const trainingChoice = onboardingTrainingChoice({ billingEnabled: proMembershipEnabled(),
        hasExistingPlan: useTrainingPlanStore.getState().initialized, proAllowed: getProAccess().allowed });
      const startDate = data.programStartDate || toYMD(new Date());
      if (trainingChoice === 'structured') {
        useTrainingPlanStore.getState().ensureInitialized({
          goalType:         data.goalType,
          programStartDate: startDate,
        });
      }
      // Confirm open mode on disk before unlocking the main tabs. A close or
      // storage failure here must not leave a new unpaid account structured.
      if (trainingChoice === 'open') await saveTrainingPlanChoice(currentLease!, { open: true }, current);
      if (trainingChoice === 'structured') {
        setGoalType(data.goalType, data.secondaryGoalTypes);
        setProgramStartDate(startDate);
      }
      if (trainingChoice === 'structured' && data.goalType === 'race_prep' && data.raceName && data.raceDate) {
        const alreadyAdded = races.some(r => r.name === data.raceName && r.date === data.raceDate);
        if (!alreadyAdded) {
          addRace({
            name:     data.raceName,
            date:     data.raceDate,
            distance: data.raceDistance,
            priority: data.racePriority,
          });
        }
      }

      // 6. Mark onboarding complete — root layout will redirect to tabs
      await finishSetup();
    } catch {
      setError('Your training setup could not be saved. Keep this screen open and retry.');
    } finally {
      buildingRef.current = false;
      setBuilding(false);
    }
  }

  if (showFinish) return <FinishCelebration enter={enterApp} />;

  if (quickStart) return (
    <ScrollView style={s.root} contentContainerStyle={{ padding: spacing.xl, gap: spacing.md }}>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 28, fontWeight: '700' }}>
        Track your first workout
      </Text>
      <Text style={{ color: colors.textMuted, fontSize: 16, lineHeight: 24 }}>
        Choose an activity and record at your own pace. You can set a training goal later.
      </Text>
      {error ? <Text accessibilityRole="alert" style={{ color: colors.critical }}>{error}</Text> : null}
      <Button label="Choose an activity" busyLabel={building ? 'Saving setup…' : undefined}
        onPress={() => { void handleBuild(); }} />
      <Button label="Back" variant="secondary" disabled={building} onPress={() => router.back()} />
    </ScrollView>
  );

  return (
    <ScrollView
      style={s.root}
      contentContainerStyle={s.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Header */}
      <View style={s.hero}>
        <Text style={s.heroEmoji}>✦</Text>
        <Text style={s.heroTitle}>Your plan is ready</Text>
        <Text style={s.heroSub}>
          StrideOS has everything it needs to calibrate your training system.
        </Text>
      </View>

      <View style={s.section}>
        <Text style={s.sectionLabel}>PROFILE IDENTITY</Text>
        <Text style={s.heroSub}>{displayName}</Text>
        <Pressable accessibilityRole="button" onPress={() => router.push('/onboarding/identity')}>
          <Text style={{ color: colors.primary, paddingVertical: 10 }}>Edit name, username &amp; visibility</Text>
        </Pressable>
      </View>

      {/* Summary card */}
      <View style={s.summaryCard}>
        <Text style={s.summaryTitle}>PROFILE SUMMARY</Text>
        <SummaryRow label="Goal"           value={trainingGoalBlend(data.goalType, data.secondaryGoalTypes).summary} />
        <SummaryRow label="Training style" value={STYLE_LABELS[data.trainingStyle] ?? data.trainingStyle} />
        <SummaryRow label="Strength"       value={STRENGTH_LABELS[data.strengthLevel] ?? data.strengthLevel} />
        <SummaryRow
          label="Experience"
          value={
            data.yearsRunning === 0
              ? '< 1 year running'
              : `${data.yearsRunning} yr${data.yearsRunning === 1 ? '' : 's'} · ${data.weeklyMileage} mi/wk`
          }
        />
        <SummaryRow
          label="Available days"
          value={`${data.availableDays.length} days · ${data.targetSessions} sessions/wk`}
        />
        {hasPR && data.prDistance && (
          <SummaryRow
            label={`${DISTANCE_LABELS[data.prDistance]} PR`}
            value={formatTime(data.prTimeSeconds)}
          />
        )}
        {vdotCalc ? (
          <SummaryRow label="VDOT (from PR)" value={vdotCalc.toFixed(1)} />
        ) : (
          <SummaryRow label="VDOT (estimated)" value={vdotFinal.toString()} />
        )}
        {hrMaxEst && (
          <SummaryRow label="Est. HRmax" value={`${hrMaxEst} bpm`} />
        )}
      </View>

      {/* What gets generated */}
      <View style={s.generatesCard}>
        <Text style={s.generatesTitle}>YOUR TRAINING FOUNDATION</Text>
        {[
          'Pace zones calibrated to your fitness',
          'Heart rate training zones',
          pro.allowed ? 'Personalized weekly training structure' : 'Open training · record at your own pace',
          'Fatigue & recovery thresholds',
          'Initial performance baseline',
        ].map(item => (
          <View key={item} style={s.generateRow}>
            <Text style={s.generateDot}>·</Text>
            <Text style={s.generateItem}>{item}</Text>
          </View>
        ))}
      </View>

      {error ? <Text accessibilityRole="alert" style={{ color: colors.critical }}>{error}</Text> : null}

      <View style={{ gap: spacing.sm, marginBottom: spacing.md }}>
        <OnboardingProgress step={ONBOARDING_TOTAL_STEPS - 1} total={ONBOARDING_TOTAL_STEPS - 1} />
      </View>

      <Button label={pro.allowed ? 'Build my training plan' : 'Finish setup'} onPress={handleBuild}
        busyLabel={building ? pro.allowed ? 'Preparing your training plan…' : 'Saving your setup…' : undefined} />

      <Text style={s.disclaimer}>
        A StrideOS account is required to use the app.
        You can refine your training settings in Profile.
      </Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: {
    flex:            1,
    backgroundColor: colors.bg,
  },
  content: {
    padding:    spacing.lg,
    gap:        spacing.lg,
    paddingTop: 72,
  },
  hero: {
    alignItems: 'center',
    gap:        spacing.sm,
    paddingBottom: spacing.md,
  },
  heroEmoji: {
    fontSize:   40,
    color:      colors.primary,
    marginBottom: spacing.xs,
  },
  heroTitle: {
    color:      colors.text,
    fontSize:   28,
    fontWeight: FontWeight.black,
    textAlign:  'center',
  },
  heroSub: {
    color:      colors.textSubtle,
    fontSize:   FontSize.sm,
    lineHeight: 20,
    textAlign:  'center',
  },
  section: {
    gap: spacing.xs,
  },
  sectionLabel: {
    color:         colors.textMuted,
    fontSize:      10,
    fontWeight:    FontWeight.black,
    letterSpacing: 0.6,
  },

  summaryCard: {
    backgroundColor: colors.card,
    borderRadius:    12,
    padding:         spacing.md,
    borderWidth:     1,
    borderColor:     colors.border,
    gap:             spacing.sm,
  },
  summaryTitle: {
    color:         colors.textMuted,
    fontSize:      10,
    fontWeight:    FontWeight.black,
    letterSpacing: 0.6,
    marginBottom:  spacing.xs,
  },
  summaryRow: {
    flexDirection:  'row',
    justifyContent: 'space-between',
    alignItems:     'center',
  },
  summaryLabel: {
    color:    colors.textSubtle,
    fontSize: FontSize.sm,
  },
  summaryValue: {
    color:      colors.text,
    fontSize:   FontSize.sm,
    fontWeight: FontWeight.bold,
  },
  generatesCard: {
    backgroundColor: colors.card,
    borderRadius:    12,
    padding:         spacing.md,
    borderWidth:     1,
    borderColor:     colors.border,
    gap:             spacing.xs,
  },
  generatesTitle: {
    color:         colors.textMuted,
    fontSize:      10,
    fontWeight:    FontWeight.black,
    letterSpacing: 0.6,
    marginBottom:  spacing.xs,
  },
  generateRow: {
    flexDirection: 'row',
    gap:           spacing.xs,
    alignItems:    'flex-start',
  },
  generateDot: {
    color:    colors.primary,
    fontSize: FontSize.base,
    fontWeight: FontWeight.black,
  },
  generateItem: {
    color:    colors.textSubtle,
    fontSize: FontSize.sm,
    flex:     1,
  },
  disclaimer: {
    color:      colors.textMuted,
    fontSize:   FontSize.xs,
    lineHeight: 18,
    textAlign:  'center',
    paddingBottom: spacing.xl,
  },
});
