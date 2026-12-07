// ─── Strength Training Type System ────────────────────────────────────────────
//
// Covers the full lifecycle: exercise library → session generation → execution
// → logging → analytics → coach integration.
//
// Movement patterns follow Boyle's Joint-by-Joint approach (2009) adapted
// for endurance athletes: compound lower-body patterns (squat, hinge, lunge)
// dominate; upper body and core serve injury resilience and running economy.
//
// AI REPLACEMENT HOOK: strengthEngine.generateStrengthWeek() is the designated
// boundary. A Claude call can receive StrengthEngineInput and return an identical
// StrengthWeek — adding periodized progressions, personalised loading, and
// athlete-specific rationale — without any changes to downstream stores or UI.

// ─── Movement patterns ────────────────────────────────────────────────────────

export type MovementPattern =
  | 'squat'
  | 'hinge'
  | 'lunge'
  | 'push'
  | 'pull'
  | 'carry'
  | 'trunk'
  | 'calf_ankle'
  | 'plyometric'
  | 'mobility';

// ─── Strength goals ───────────────────────────────────────────────────────────

export type StrengthGoal =
  | 'force_production'
  | 'hypertrophy'
  | 'tendon_capacity'
  | 'running_economy'
  | 'injury_resilience'
  | 'power'
  | 'maintenance'
  | 'deload'
  | 'taper_support';

// ─── Session type ─────────────────────────────────────────────────────────────

export type StrengthSessionType =
  | 'full_body'
  | 'lower_power'
  | 'running_economy'
  | 'prehab'
  | 'activation';

// ─── Exercise definition (static library entry) ───────────────────────────────

export type EquipmentOption = 'barbell' | 'dumbbell' | 'bodyweight' | 'machine' | 'band' | 'kettlebell';

export type Exercise = {
  id:               string;
  name:             string;
  pattern:          MovementPattern;
  equipment:        EquipmentOption[];
  unilateral:       boolean;   // true = single-leg / single-arm
  cnsLoad:          'low' | 'medium' | 'high';
  coachingCues:     string[];
  contraindications: string[];  // injury conditions making this exercise risky
  rationale:        string;    // running-specific benefit (1–2 sentences)
};

// ─── Structured prescription schemes ─────────────────────────────────────────

export type RepScheme =
  | {
      kind: 'reps';
      repsMin?: number;
      repsMax?: number;
      label?: string;
      perSide?: boolean;
    }
  | {
      kind: 'duration';
      secondsMin: number;
      secondsMax?: number;
      perSide?: boolean;
    }
  | {
      kind: 'distance';
      metersMin: number;
      metersMax?: number;
      perSide?: boolean;
    }
  | {
      kind: 'reps_hold';
      repsMin: number;
      repsMax?: number;
      holdSeconds: number;
      perSide?: boolean;
    }
  | {
      kind: 'reps_tempo';
      repsMin: number;
      repsMax?: number;
      tempo: string;
      perSide?: boolean;
    };

// ─── Planned exercise (within a session) ─────────────────────────────────────

export type PlannedExercise = {
  exerciseId:       string;
  exercise:         Exercise;
  sets:             number;
  repRange:         [number, number];  // [min, max]
  repScheme?:       RepScheme;         // structured prescription; repRange remains the legacy fallback
  loadTarget:       string;           // "Bodyweight", "60–70% 1RM", "RPE 7"
  rpe:              number;
  rir:              number;           // reps in reserve
  tempo:            string;           // "3:1:1" = eccentric:pause:concentric
  restSeconds:      number;
  progressionRule:  string;           // "Add 1 rep/week; then add load when top of range achieved"
  regressionRule:   string;           // "Drop 1 set or reduce load by 10% if unable to maintain form"
  coachingCues:     string[];
  rationale:        string;
  notes?:           string;
};

// ─── Complete strength session ────────────────────────────────────────────────

export type StrengthSession = {
  goalProfile?: import('./goalIntent').GoalProfileId;
  id:               string;           // stable: "strength_{type}_{weekInBlock}_{index}"
  title:            string;
  goal:             StrengthGoal;
  sessionType:      StrengthSessionType;
  targetDuration:   number;           // minutes
  primaryPatterns:  MovementPattern[];
  exercises:        PlannedExercise[];
  warmupProtocol:   string;
  cooldownProtocol: string;
  purpose:          string;           // one-sentence what + why
  rationale:        string;           // physiological basis (2–3 sentences)
  progressionNote:  string;
  lowerDemand?: 'reduced_support';
};

// ─── Weekly strength plan ─────────────────────────────────────────────────────

export type StrengthProgressionState = 'progress' | 'maintain' | 'regress';

export type StrengthWeek = {
  sessions:         StrengthSession[];
  sessionDays:      number[];          // day indices (0=Mon) where sessions are scheduled
  weeklyVolumeSets: number;
  primaryGoal:      StrengthGoal;
  phaseNote:        string;
  phaseRationale:   string;
  generatedAt:      number;

  // Earned-progression decision (src/utils/strengthEngine.ts applyEarnedProgression).
  // Programmed weights never auto-increase — this only reflects whether the
  // athlete's recent execution has earned the RIGHT to push load higher next
  // time they log a session (see suggestProgression in strengthHistory.ts).
  progressionState:  StrengthProgressionState;
  progressionReason: string;
};

// ─── Completed set ────────────────────────────────────────────────────────────

export type CompletedSet = {
  id?:          string;
  dropSetGroupId?: string;
  reps?:        number;
  // Legacy display value. New execution paths persist the structured fields
  // below instead of requiring this free text to be parsed later.
  load?:        string;
  weight?:      number;
  weightUnit?:  'lb' | 'kg';
  bandLevel?:   import('../utils/strengthSession').BandLevel;
  bandCustomLabel?: string;
  holdSeconds?: number;
  distanceMeters?: number;
  rpe?:         number;    // 1–10 actual
  isWarmup?:    boolean;
  completed:    boolean;
  notes?:       string;
};

// ─── Completed exercise within a session ─────────────────────────────────────

export type CompletedExercise = {
  impactResponse?: import('../utils/plyometricFeedback').PlyometricResponseFeedback;
  exerciseId: string;
  templateExerciseId?: string;
  group?: import('../utils/strengthTemplates').StrengthExerciseGroup;
  name?:      string;
  equipmentType?: import('../utils/strengthSession').EquipmentType;
  sets:       CompletedSet[];
  // Completion audit fields. They are optional so historic records retain
  // their original meaning rather than receiving invented execution detail.
  skipped?:   boolean;
  substitutedFromExerciseId?: string;
  substitutedFromPrescription?: { exerciseId: string; name: string; sets: number; reps: string; repScheme?: RepScheme; targetRpe?: number; restSeconds?: number; loadTarget?: string };
  added?:     boolean;
  notes?:     string;
  /** Original captured prescription for new records; absent is unknown for
   * historical records. Never reconstructed from what the athlete performed. */
  prescription?: { sets: number; reps: string; repScheme?: RepScheme; targetRpe?: number; restSeconds?: number; loadTarget?: string };
};

// ─── Per-exercise detail captured during the active workout ──────────────────

export type ExerciseSessionDetail = {
  exerciseId: string;
  weightLb?:  number;   // weight used, stored in lb (convert for metric display)
  status:     'done' | 'skipped' | 'pending';
};

// ─── Strength log record (persisted) ─────────────────────────────────────────
//
// All fields are required. The `migrateStrengthRecord` function in strengthStore
// backfills defaults for records written before a field was added.

export type StrengthLogRecord = Partial<import('./activity').RecordedWorkoutHeartRate> & {
  workoutInstanceId?: string;
  templateId?: string;
  id:              string;    // "sw${week}_${sessionId}_${index}"
  /** Logical schedule slot when a fresh performance replaces a deliberately deleted log. */
  completionKey?: string;
  sessionId:       string;   // original session id
  // Canonical `week:${date}:strength:${strengthId}` scheduled-session id, set
  // when the caller already knows it (e.g. manual completion from the
  // Strength screen, where `sessionId` above is a completionKey, not a raw
  // strength id). Optional — most callers derive this from `sessionId`.
  scheduledSessionId?: string;
  sessionType:     StrengthSessionType;
  goal:            StrengthGoal;
  week:            number;
  timestamp:       number;
  completed:       true;     // discriminant — all persisted records are completed
  skipped?:        boolean;
  skippedReason?:  string;
  completionClassification?: import('./activity').CompletionClassification;

  plannedDuration:  number;
  actualDuration?:  number;
  exercises:        CompletedExercise[];
  exerciseDetails?: ExerciseSessionDetail[];  // per-exercise weights + status
  overallRpe?:      number;
  notes?:           string;
  source:           'generated' | 'manual' | 'preset';
  presetId?:        string;
  workoutName?:     string;

  fatigueBefore:   number;
  fatigueAfter:    number;
  fatigueDelta:    number;
  estimatedLoad:   number;  // sets × avg_reps × rpe_factor — strength TSS analog
};

// ─── Engine input ─────────────────────────────────────────────────────────────

export type StrengthEngineInput = {
  /** Missing/legacy remains1 so an update does not replace an existing plan. */
  programmingVersion?: 1 | 2;
  strengthLevel?: import('./training').StrengthLevel;
  goalType?: import('./plan').TrainingGoalType;
  secondaryGoalTypes?: import('./plan').TrainingGoalType[];
  goalIntent?: import('./goalIntent').GoalIntent;
  availableEquipment?: EquipmentOption[];
  exercisePreferences?: Record<string, string>;
  goalScopeId?: string;
  referenceDate?: string;
  runningHistory?: import('./training').CompletedWorkoutRecord[];
  activeStrengthSessionId?: string | null;
  trainingPhase:    import('./training').TrainingPhase;
  progressionLevel: import('./training').ProgressionLevel;
  weeklyMileage:    number;
  currentWeek:      number;
  fatigueScore:     number;
  recoveryScore:    number;
  soreness:         number | null;  // 1–10
  injuryRisk:       boolean;
  acwr:             number;
  weeksToRace:      number;
  availableTimeMin: number;         // max session duration in minutes (default 60)
  liftDays?:        import('./athlete').TrainingDay[];
  strengthHistory:  StrengthLogRecord[];
  // Hybrid goal type: cap RPE on run-quality weeks so lifting doesn't compound
  // with running-intensity fatigue.
  hybridBalance?:   boolean;
};

// ─── Strength coach insight input ─────────────────────────────────────────────

export type StrengthCoachInput = {
  trainingPhase:           import('./training').TrainingPhase;
  fatigueScore:            number;
  recoveryScore:           number;
  soreness:                number | null;
  acwr:                    number;
  weeklyMileage:           number;
  strengthSessionsThisWeek: number;
  plannedStrengthSessions: number;
  weeksToRace:             number;
  strengthHistory:         StrengthLogRecord[];
};
