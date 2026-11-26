import { Platform } from 'react-native';
import * as Speech from 'expo-speech';
import { setAudioModeAsync, setIsAudioActiveAsync } from 'expo-audio';

import { useSettingsStore } from '../store/settingsStore';
import { useVoiceLogStore } from '../store/voiceLogStore';
import { shouldSpeakVoiceCue, type VoiceCueCategory } from '../utils/voiceCoaching';
import { planVoiceCueDelivery, type VoiceDeliveryState } from '../utils/voiceCoachDelivery';

type QueueItem = {
  cueId: string;
  text: string;
  category: VoiceCueCategory;
  priority: number;
  at: number;
  preview: boolean;
};

const queue: QueueItem[] = [];
const lastCategoryPlayedAt: Partial<Record<VoiceCueCategory, number>> = {};
const lastCategoryText: Partial<Record<VoiceCueCategory, string>> = {};
let active: QueueItem | undefined;
let playback: Promise<void> | undefined;
let cancelSpeech: (() => void) | undefined;
let generation = 0;

function record(item: QueueItem, state: VoiceDeliveryState, reason?: string): void {
  useVoiceLogStore.getState().record({
    cueId: item.cueId, category: item.category, text: item.text, state, at: Date.now(), reason,
  });
}

async function speak(item: QueueItem): Promise<string | undefined> {
  return new Promise(resolve => {
    let started = false;
    function finish(reason?: string) {
      if (cancelSpeech !== cancel) return;
      cancelSpeech = undefined;
      clearTimeout(timeout);
      resolve(reason);
    }
    function cancel(reason = 'stopped') {
      if (cancelSpeech !== cancel) return;
      cancelSpeech = undefined;
      clearTimeout(timeout);
      void Speech.stop().catch(() => undefined).finally(() => resolve(reason));
    }
    // A cancelled or interrupted iOS synthesizer can miss a delegate callback.
    const timeout = setTimeout(() => cancel('speech_timeout'), 25_000);
    cancelSpeech = cancel;
    try {
      Speech.speak(item.text, {
        rate: 0.92,
        pitch: 1,
        useApplicationAudioSession: true,
        onStart: () => { started = true; },
        onDone: () => finish(started ? undefined : 'speech_never_started'),
        onStopped: () => finish('stopped'),
        onError: () => finish('speech_error'),
      });
    } catch {
      finish('speech_error');
    }
  });
}

async function drain() {
  let sessionConfigured = false;
  try {
    while (queue.length) {
      queue.sort((a, b) => b.priority - a.priority);
      const item = queue.shift()!;
      const settings = useSettingsStore.getState();
      if (Date.now() - item.at > 20_000 || !shouldSpeakVoiceCue(settings.voiceCueMode, settings.voiceCuePreferences, item.category)) {
        record(item, 'suppressed', 'cue_expired_or_disabled');
        continue;
      }
      active = item;
      const current = generation;
      if (!sessionConfigured) {
        try {
          await setAudioModeAsync({
            playsInSilentMode: true,
            interruptionMode: 'duckOthers',
            allowsRecording: false,
            shouldPlayInBackground: true,
            shouldRouteThroughEarpiece: false,
          });
          if (Platform.OS === 'ios') await setIsAudioActiveAsync(true);
          sessionConfigured = true;
        } catch {
          record(item, 'failed', 'audio_session_failed');
          continue;
        }
      }
      if (current !== generation) continue;
      const reason = await speak(item);
      if (reason) {
        record(item, reason === 'stopped' ? 'suppressed' : 'failed', reason);
      } else {
        if (!item.preview) {
          lastCategoryPlayedAt[item.category] = Date.now();
          lastCategoryText[item.category] = item.text;
        }
        record(item, 'played');
      }
      active = undefined;
    }
  } finally {
    active = undefined;
    if (sessionConfigured) {
      const release = Platform.OS === 'ios'
        ? setIsAudioActiveAsync(false)
        : setAudioModeAsync({ interruptionMode: 'mixWithOthers' });
      await release.catch(() => undefined);
    }
  }
}

function startPlayback() {
  if (playback || queue.length === 0) return;
  playback = Promise.resolve().then(drain).finally(() => {
    playback = undefined;
    startPlayback();
  });
}

export function enqueueVoiceCoachCue(
  text: string,
  category: VoiceCueCategory = 'motivation',
  preview = false,
): VoiceDeliveryState {
  const settings = useSettingsStore.getState();
  const now = Date.now();
  const plan = planVoiceCueDelivery({
    text, category, mode: settings.voiceCueMode, preferences: settings.voiceCuePreferences,
    now, lastCategoryPlayedAt: preview ? undefined : lastCategoryPlayedAt,
    lastCategoryText, platform: Platform.OS,
  });
  const item: QueueItem = {
    cueId: `voice_${category}_${now}_${Math.random().toString(36).slice(2, 7)}`,
    text: text.trim(), category, priority: plan.priority, at: now, preview,
  };
  if (useSettingsStore.persist?.hasHydrated?.() === false) {
    record(item, 'suppressed', 'settings_not_loaded');
    return 'suppressed';
  }
  if (plan.state !== 'queued') {
    record(item, plan.state, plan.reason);
    return plan.state;
  }
  if ([active, ...queue].some(other => other?.text === item.text && other.category === category)) {
    record(item, 'suppressed', 'duplicate_pending');
    return 'suppressed';
  }
  queue.push(item);
  record(item, 'queued');
  startPlayback();
  return 'queued';
}

/** Let a location wake finish a short spoken cue before returning control to iOS. */
export async function waitForWorkoutVoicePlayback(): Promise<void> {
  if (Platform.OS !== 'ios' || !playback) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([playback, new Promise<void>(resolve => { timer = setTimeout(resolve, 8_000); })]);
  } finally {
    clearTimeout(timer);
  }
}

export function clearVoiceCoachQueue(): void {
  generation += 1;
  queue.length = 0;
  cancelSpeech?.();
}

export function testVoiceCoaching(): VoiceDeliveryState {
  const { voiceCueMode, voiceCuePreferences } = useSettingsStore.getState();
  const category = (Object.keys(voiceCuePreferences) as VoiceCueCategory[])
    .find(key => shouldSpeakVoiceCue(voiceCueMode, voiceCuePreferences, key));
  if (!category) return 'suppressed';
  return enqueueVoiceCoachCue('StrideOS voice coaching test. Audio cues are ready.', category, true);
}
