import assert from 'node:assert/strict';
import Module from 'node:module';
import test from 'node:test';
import type { SpeechOptions } from 'expo-speech';
import type { VoiceCueMode } from '../../src/utils/voiceCoaching';

const settle = () => new Promise(resolve => setImmediate(resolve));

function harness() {
  const log: { text: string; state: string; reason?: string }[] = [];
  const calls: string[] = [];
  const speeches: { text: string; options: SpeechOptions }[] = [];
  const settings = { voiceCueMode: 'coach' as VoiceCueMode, voiceCuePreferences: {
    interval: true, runWalk: true, pace: true, heartRate: true, navigation: true,
    hydration: true, fueling: true, technique: true, motivation: true,
  } };
  let failActivation = false;
  const loader = Module as unknown as { _load: (name: string, ...args: unknown[]) => unknown };
  const original = loader._load;
  const mocks: Record<string, unknown> = {
    'react-native': { Platform: { OS: 'ios' } },
    'expo-audio': {
      setAudioModeAsync: async (mode: { shouldPlayInBackground: boolean; playsInSilentMode: boolean }) => {
        assert.equal(mode.shouldPlayInBackground, true);
        assert.equal(mode.playsInSilentMode, true);
        calls.push('configure');
      },
      setIsAudioActiveAsync: async (active: boolean) => {
        calls.push(active ? 'activate' : 'deactivate');
        if (active && failActivation) throw new Error('activation failed');
      },
    },
    'expo-speech': {
      speak: (text: string, options: SpeechOptions) => {
        assert.equal(options.useApplicationAudioSession, true);
        calls.push(text);
        speeches.push({ text, options });
      },
      stop: async () => { calls.push('stop'); },
    },
    '../store/settingsStore': { useSettingsStore: { getState: () => settings } },
    '../store/voiceLogStore': { useVoiceLogStore: { getState: () => ({ record: (entry: typeof log[number]) => log.push(entry) }) } },
  };
  const coachPath = '../../src/lib/voiceCoach';
  const cuePath = '../../src/lib/voiceCue';
  delete require.cache[require.resolve(coachPath)];
  delete require.cache[require.resolve(cuePath)];
  loader._load = function (name, ...args) { return Object.hasOwn(mocks, name) ? mocks[name] : original.call(this, name, ...args); };
  let coach: typeof import('../../src/lib/voiceCoach');
  let cue: typeof import('../../src/lib/voiceCue');
  try { coach = require(coachPath); cue = require(cuePath); } finally { loader._load = original; }
  return { ...coach, ...cue, calls, log, speeches, settings, failActivation: () => { failActivation = true; },
    finish(index: number) { speeches[index]!.options.onStart?.(); speeches[index]!.options.onDone?.(); } };
}

test('iOS activates before requesting speech, deduplicates concurrent cues, and releases audio afterward', async () => {
  const h = harness();
  assert.equal(h.enqueueVoiceCoachCue('Starting workout.', 'interval'), 'queued');
  await settle();
  assert.deepEqual(h.calls, ['configure', 'activate', 'Starting workout.']);
  assert.equal(h.enqueueVoiceCoachCue('Starting workout.', 'interval'), 'suppressed');
  assert.equal(h.enqueueVoiceCoachCue('Start the warm-up.', 'interval'), 'queued');
  h.finish(0);
  await settle();
  h.finish(1);
  await h.waitForWorkoutVoicePlayback();
  assert.deepEqual(h.calls, ['configure', 'activate', 'Starting workout.', 'Start the warm-up.', 'deactivate']);
  assert.equal(h.enqueueVoiceCoachCue('Start the warm-up.', 'interval'), 'cooldown');
  assert.equal(h.enqueueVoiceCoachCue('Start the first interval.', 'interval'), 'queued');
  await settle();
  h.finish(2);
  await h.waitForWorkoutVoicePlayback();
  assert.equal(h.log.filter(entry => entry.state === 'played').length, 3);
});

test('audible completion is not reported after a failed activation, cancelled cue or missing start callback', async () => {
  const failed = harness();
  failed.failActivation();
  failed.enqueueVoiceCoachCue('Half mile complete.', 'pace');
  await failed.waitForWorkoutVoicePlayback();
  assert.equal(failed.speeches.length, 0);
  assert.equal(failed.log.at(-1)?.reason, 'audio_session_failed');

  const h = harness();
  h.enqueueVoiceCoachCue('Turn right.', 'navigation');
  await settle();
  h.clearVoiceCoachQueue();
  await h.waitForWorkoutVoicePlayback();
  assert.equal(h.log.at(-1)?.reason, 'stopped');
  assert.equal(h.calls.at(-1), 'deactivate');
  h.enqueueVoiceCoachCue('Turn left.', 'navigation');
  await settle();
  h.speeches[1]!.options.onDone?.();
  await h.waitForWorkoutVoicePlayback();
  assert.equal(h.log.at(-1)?.reason, 'speech_never_started');
});

test('voice preview honors modes and simultaneous reminders keep each enabled cue independent', async () => {
  const h = harness();
  h.settings.voiceCueMode = 'minimal';
  assert.equal(h.testVoiceCoaching(), 'queued');
  await settle();
  h.finish(0);
  await h.waitForWorkoutVoicePlayback();

  h.settings.voiceCuePreferences.hydration = false;
  assert.equal(h.enqueueRunReminderVoice(8, 20), 'queued');
  await settle();
  assert.equal(h.speeches[1]?.text, 'Fuel reminder. Take approximately 20 grams of carbohydrate.');
  h.finish(1);
  await h.waitForWorkoutVoicePlayback();

  h.settings.voiceCueMode = 'silent';
  assert.equal(h.testVoiceCoaching(), 'suppressed');
  assert.equal(h.enqueueRunReminderVoice(8, 20), 'suppressed');
  assert.equal(h.speeches.length, 2);
});
