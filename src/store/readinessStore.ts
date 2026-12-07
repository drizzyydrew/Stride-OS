import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createAppJSONStorage, getAppStorage } from './persistStorage';

import { calculateReadiness, type ReadinessContext } from '../utils/readinessScore';
import { migrateReadinessState, READINESS_STORE_SCHEMA_VERSION } from '../utils/readinessMigration';
import { trainingDay, type TrainingDay } from '../utils/trainingRewards';
import { captureOwnerLease, ownerLeaseIsCurrent } from '../lib/localDataOwner';
import type { DailyReadiness, ReadinessInputs } from '../types/readiness';

const STORAGE_KEY = 'readiness-store';
const storage = createAppJSONStorage();
let readinessWrite: Promise<unknown> = Promise.resolve();
const serializedStorage: typeof storage = storage && {
  ...storage,
  setItem(name, value) {
    const lease = captureOwnerLease();
    const pending = readinessWrite.catch(() => undefined).then(async () => {
      if (ownerLeaseIsCurrent(lease)) await storage.setItem(name, value);
    });
    void pending.catch(() => undefined);
    readinessWrite = pending;
    return pending;
  },
};

const HISTORY_LIMIT = 120; // ~4 months of daily check-ins

type ReadinessStore = {
  schemaVersion: number;
  todayReadiness: DailyReadiness | null;
  history: DailyReadiness[]; // ascending by date, one entry per day
  reminderEnabled: boolean;
  restDays: TrainingDay[];
  pointCheckIns: TrainingDay[];

  submitReadiness: (inputs: ReadinessInputs, context?: ReadinessContext) => Promise<void>;
  acknowledgeRestDay: () => void;
  setReminderEnabled: (enabled: boolean) => void;
};

export const useReadinessStore = create<ReadinessStore>()(
  persist(
    (set, get) => ({
      schemaVersion: READINESS_STORE_SCHEMA_VERSION,
      todayReadiness: null,
      history: [],
      reminderEnabled: false,
      restDays: [],
      pointCheckIns: [],

      submitReadiness: async (inputs, context = {}) => {
        const lease = captureOwnerLease();
        if (!lease || !useReadinessStore.persist.hasHydrated()) {
          throw new Error('Check-in storage is still loading');
        }

        const day = trainingDay();
        const previous = get();
        const existingHistory = previous.history.filter(entry => entry.date !== day.date);
        const priorDay = [...existingHistory].reverse().find(entry => entry.score !== undefined);
        const result = calculateReadiness(inputs, existingHistory, {
          ...context,
          referenceDateKey: context.referenceDateKey ?? day.date,
          priorDayScore: context.priorDayScore ?? priorDay?.score,
        });
        const entry: DailyReadiness = {
          ...inputs,
          schemaVersion: READINESS_STORE_SCHEMA_VERSION,
          date: day.date,
          score: result.score,
          sleepMinutesTotal: result.sleepMinutesTotal,
          details: result.details,
        };
        const pointCheckIns = previous.pointCheckIns.some(item => item.date === day.date)
          ? previous.pointCheckIns : [...previous.pointCheckIns, day].slice(-HISTORY_LIMIT);
        set({
          todayReadiness: entry,
          pointCheckIns,
          history: [...existingHistory, entry].sort((a, b) => a.date.localeCompare(b.date)).slice(-HISTORY_LIMIT),
        });
        try {
          await readinessWrite;
          if (!ownerLeaseIsCurrent(lease)) throw new Error('Check-in account changed');
          const raw = await getAppStorage().getItemOnce(STORAGE_KEY);
          const saved = raw && JSON.parse(raw).state as Partial<ReadinessStore> | null;
          if (!ownerLeaseIsCurrent(lease) || !saved || JSON.stringify(saved.todayReadiness) !== JSON.stringify(entry)
            || !saved.history?.some(item => JSON.stringify(item) === JSON.stringify(entry))
            || !saved.pointCheckIns?.some(item => item.date === day.date)) {
            throw new Error('Could not confirm the check-in save');
          }
        } catch (error) {
          if (ownerLeaseIsCurrent(lease) && get().todayReadiness === entry) {
            set({ todayReadiness: previous.todayReadiness, history: previous.history, pointCheckIns: previous.pointCheckIns });
          }
          throw error;
        }
      },

      acknowledgeRestDay: () => {
        if (!captureOwnerLease()) return;
        const day = trainingDay();
        if (get().restDays.some(item => item.date === day.date)) return;
        set(state => ({ restDays: [...state.restDays, day] }));
      },
      setReminderEnabled: (enabled) => set({ reminderEnabled: enabled }),
    }),
    {
      name: STORAGE_KEY,
      version: READINESS_STORE_SCHEMA_VERSION,
      storage: serializedStorage,
      migrate: persisted => migrateReadinessState(persisted),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        const migrated = migrateReadinessState(state);
        state.schemaVersion = migrated.schemaVersion;
        state.todayReadiness = migrated.todayReadiness;
        state.history = migrated.history;
        state.reminderEnabled = migrated.reminderEnabled;
      },
    },
  ),
);
