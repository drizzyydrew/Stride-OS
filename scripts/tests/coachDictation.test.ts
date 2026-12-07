import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = readFileSync('src/hooks/useCoachDictation.ts', 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;

function harness() {
  const emitter = new EventEmitter();
  const app = new EventEmitter();
  const starts: any[] = [];
  const sends: string[] = [];
  const haptics: string[] = [];
  const effects: { dependencies: unknown[]; clean?: () => void }[] = [];
  const values: any[] = [];
  let cursor = 0;
  let owner = 'A';
  let draft = 'Could you check my plan?';
  let allowed = true;
  let prepareCount = 0;
  let restoreCount = 0;
  let stopCount = 0;
  let abortCount = 0;
  const speech = {
    addListener(name: string, fn: (...args: any[]) => void) {
      emitter.on(name, fn);
      return { remove: () => emitter.off(name, fn) };
    },
    getStateAsync: async () => 'inactive',
    requestMicrophonePermissionsAsync: async () => ({ granted: allowed, canAskAgain: false }),
    start: (options: unknown) => starts.push(options),
    stop: () => { stopCount++; },
    abort: () => { abortCount++; },
  };
  const react = {
    useRef: (initial: unknown) => {
      const index = cursor++;
      return values[index] ??= { current: initial };
    },
    useState: (initial: unknown) => {
      const index = cursor++;
      if (!(index in values)) values[index] = initial;
      return [values[index], (next: unknown) => { values[index] = next; }];
    },
    useCallback: (fn: unknown) => {
      const index = cursor++;
      return values[index] ??= fn;
    },
    useEffect: (fn: () => void | (() => void), dependencies: unknown[]) => {
      const index = cursor++;
      const old = effects[index];
      if (!old || dependencies.some((value, i) => !Object.is(value, old.dependencies[i]))) {
        old?.clean?.();
        effects[index] = { dependencies, clean: fn() || undefined };
      }
    },
  };
  const expoMocks: Record<string, unknown> = {
    'expo-router': { useFocusEffect: (fn: () => () => void) => react.useEffect(fn, [fn]) },
    'expo-haptics': { impactAsync: async (style: string) => { haptics.push(style); }, ImpactFeedbackStyle: { Light: 'light' } },
    'expo-modules-core': { requireOptionalNativeModule: () => ({
      supportsOfflineSpeech: () => true,
      prepareAudio: () => { prepareCount++; },
      restoreAudio: () => { restoreCount++; },
    }) },
    'expo-localization': { getLocales: () => [{ languageTag: 'en-US' }] },
    'expo-speech-recognition': { ExpoSpeechRecognitionModule: speech },
    'react-native': {
      AppState: { addEventListener: (name: string, fn: (...args: any[]) => void) => {
        app.on(name, fn);
        return { remove: () => app.off(name, fn) };
      } },
      Keyboard: { dismiss() {} }, Platform: { OS: 'ios' },
    },
    'react-native-reanimated': { useSharedValue: (value: number) => react.useRef({ value }).current, withTiming: (value: number) => value },
    '../lib/localDataOwner': { captureOwnerLease: () => ({ owner }), ownerLeaseIsCurrent: (lease: { owner: string }) => lease.owner === owner },
    '../store/settingsStore': { useSettingsStore: { getState: () => ({ workoutHapticsEnabled: true }) } },
    react,
  };
  const module = { exports: {} as any };
  vm.runInNewContext(compiled, { module, exports: module.exports, require: (name: string) => expoMocks[name],
    Date, setTimeout, clearTimeout, setInterval, clearInterval });
  const render = () => {
    cursor = 0;
    return module.exports.useCoachDictation({
      enabled: true, owner, draft,
      onDraft: (text: string) => { draft = text; },
      onSend: (text: string) => { sends.push(text); },
    });
  };
  const result = (transcript: string, isFinal: boolean) => emitter.emit('result', { isFinal, results: [{ transcript }] });
  const begin = async () => { await render().start(); emitter.emit('start'); };
  const close = () => effects.forEach(effect => effect?.clean?.());
  return {
    render, result, begin, close, emitter, app, starts, sends, haptics, draft: () => draft,
    setOwner: (value: string) => { owner = value; draft = ''; },
    deny: () => { allowed = false; },
    counts: () => ({ prepareCount, restoreCount, stopCount, abortCount }),
  };
}

test('voice chunks append to the existing message, Stop keeps the draft, and Send waits for the last words', async () => {
  const h = harness();
  try {
    await h.begin();
    assert.equal(h.render().phase, 'recording');
    assert.deepEqual(h.haptics, ['light']);
    assert.equal(h.starts[0].requiresOnDeviceRecognition, true);
    assert.equal(h.starts[0].recordingOptions.persist, false);
    h.result('Could we move', false);
    h.render().stop();
    assert.equal(h.render().phase, 'stopping');
    h.result('Could we move my long run?', true);
    h.emitter.emit('end');
    assert.equal(h.draft(), 'Could you check my plan? Could we move my long run?');
    assert.deepEqual(h.sends, []);

    await h.begin();
    h.result('To', false);
    h.render().stop(true);
    assert.deepEqual(h.sends, []);
    h.result('To Sunday morning?', true);
    h.emitter.emit('end');
    h.emitter.emit('end');
    assert.deepEqual(h.sends, ['Could you check my plan? Could we move my long run? To Sunday morning?']);
    assert.deepEqual(h.counts(), { prepareCount: 2, restoreCount: 2, stopCount: 2, abortCount: 0 });
  } finally { h.close(); }
});

test('discard keeps prior drafts and interrupted or stale messages aren’t sent', async () => {
  const h = harness();
  try {
    await h.begin();
    h.result('Discard these words', false);
    h.render().discard();
    h.emitter.emit('end');
    assert.equal(h.draft(), 'Could you check my plan?');

    await h.begin();
    h.result('Keep these words', false);
    h.render().stop(true);
    h.emitter.emit('error', { error: 'audio-capture' });
    h.emitter.emit('end');
    assert.match(h.draft(), /Keep these words/);
    assert.deepEqual(h.sends, []);

    await h.begin();
    h.render().stop(true);
    h.setOwner('B');
    h.render();
    h.result('private words', true);
    h.emitter.emit('end');
    assert.equal(h.draft(), '');
    assert.deepEqual(h.sends, []);
  } finally { h.close(); }
});

test('denied access preserves keyboard input and gives no start haptic', async () => {
  const h = harness();
  try {
    h.deny();
    await h.render().start();
    assert.equal(h.render().phase, 'idle');
    assert.match(h.render().notice, /Enable microphone access/);
    assert.equal(h.draft(), 'Could you check my plan?');
    assert.deepEqual(h.starts, []);
    assert.deepEqual(h.haptics, []);
  } finally { h.close(); }
});
