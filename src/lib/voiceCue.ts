import {
  clearVoiceCoachQueue,
  enqueueVoiceCoachCue,
} from './voiceCoach';
import { useSettingsStore } from '../store/settingsStore';
import { runReminderText } from '../utils/runReminderScheduler';
import { shouldSpeakVoiceCue, type VoiceCueCategory } from '../utils/voiceCoaching';

export function enqueueVoiceCue(
  text: string,
  category: VoiceCueCategory = 'motivation',
): ReturnType<typeof enqueueVoiceCoachCue> {
  return enqueueVoiceCoachCue(text, category);
}

export function clearVoiceCueQueue(): void {
  clearVoiceCoachQueue();
}

export function enqueueRunReminderVoice(hydrationAmountOz?: number, fuelAmountG?: number, preview = false) {
  const { voiceCueMode, voiceCuePreferences } = useSettingsStore.getState();
  const fluid = shouldSpeakVoiceCue(voiceCueMode, voiceCuePreferences, 'hydration') ? hydrationAmountOz : undefined;
  const fuel = shouldSpeakVoiceCue(voiceCueMode, voiceCuePreferences, 'fueling') ? fuelAmountG : undefined;
  const text = runReminderText(fluid, fuel);
  if (!text) return 'suppressed';
  return enqueueVoiceCoachCue(text, fluid === undefined ? 'fueling' : 'hydration', preview);
}
