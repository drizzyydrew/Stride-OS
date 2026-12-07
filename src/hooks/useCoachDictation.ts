import { useFocusEffect } from 'expo-router';
import { impactAsync, ImpactFeedbackStyle } from 'expo-haptics';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { getLocales } from 'expo-localization';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, Platform } from 'react-native';
import { useSharedValue, withTiming } from 'react-native-reanimated';
import type { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import { captureOwnerLease, ownerLeaseIsCurrent } from '../lib/localDataOwner';
import { useSettingsStore } from '../store/settingsStore';

const speech = (() => {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  try {
    return (require('expo-speech-recognition') as { ExpoSpeechRecognitionModule: typeof ExpoSpeechRecognitionModule })
      .ExpoSpeechRecognitionModule;
  } catch {
    return null;
  }
})();

const iosAudio = Platform.OS === 'ios' ? requireOptionalNativeModule<{
  supportsOfflineSpeech(languageTag: string): boolean;
  prepareAudio(hapticsEnabled: boolean): void;
  restoreAudio(): void;
}>('StrideCoachAudio') : null;
const available = speech != null && (Platform.OS !== 'ios' || iosAudio != null);
const MAX_DRAFT_LENGTH = 1000;
type Phase = 'idle' | 'starting' | 'recording' | 'stopping';

type Session = {
  base: string;
  final: string;
  partial: string;
  owner: string | null;
  lease: NonNullable<ReturnType<typeof captureOwnerLease>>;
  invoked: boolean;
  audioPrepared: boolean;
  discard: boolean;
  cancelled: boolean;
  sendOnEnd: boolean;
  failed: boolean;
  stopTimer?: ReturnType<typeof setTimeout>;
};

export function joinCoachDraft(...parts: string[]) {
  return parts.map(part => part.trim()).filter(Boolean).join(' ').slice(0, MAX_DRAFT_LENGTH);
}

type Options = {
  enabled: boolean;
  owner: string | null;
  draft: string;
  onDraft: (value: string) => void;
  onSend: (value: string) => void;
};

export function useCoachDictation(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const current = useRef<Session | null>(null);
  const phaseRef = useRef<Phase>('idle');
  const [phase, setPhase] = useState<Phase>('idle');
  const [notice, setNotice] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const level = useSharedValue(0);

  const updatePhase = useCallback((value: Phase) => {
    phaseRef.current = value;
    setPhase(value);
  }, []);
  const usable = useCallback((session: Session) => latest.current.enabled
    && latest.current.owner === session.owner && ownerLeaseIsCurrent(session.lease, true), []);

  const finish = useCallback((session: Session, allowSend: boolean) => {
    if (current.current !== session) return;
    current.current = null;
    clearTimeout(session.stopTimer);
    if (session.audioPrepared) {
      try { iosAudio?.restoreAudio(); } catch { /* The native audio session may already be gone. */ }
    }
    level.value = 0;
    updatePhase('idle');
    if (!usable(session) || session.cancelled) return;
    if (session.discard) {
      latest.current.onDraft(session.base);
      return;
    }
    const spoken = joinCoachDraft(session.final, session.partial);
    const draft = spoken ? joinCoachDraft(session.base, spoken) : session.base;
    latest.current.onDraft(draft);
    if (allowSend && session.sendOnEnd && !session.failed && spoken) latest.current.onSend(draft);
    else if (session.sendOnEnd && !session.failed && !spoken) setNotice('No words picked up. Your draft is still here.');
  }, [level, updatePhase, usable]);

  const abort = useCallback((discard: boolean) => {
    const session = current.current;
    if (!session) return;
    session.discard = discard;
    session.cancelled = !discard;
    session.sendOnEnd = false;
    if (!session.invoked) {
      finish(session, false);
      return;
    }
    updatePhase('stopping');
    clearTimeout(session.stopTimer);
    session.stopTimer = setTimeout(() => finish(session, false), 1500);
    try { speech?.abort(); } catch { finish(session, false); }
  }, [finish, updatePhase]);

  useFocusEffect(useCallback(() => () => abort(false), [abort]));
  useEffect(() => () => abort(false), [options.enabled, options.owner, abort]);
  useEffect(() => {
    setNotice(null);
  }, [options.owner]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => {
      if (next === 'background') abort(false);
    });
    return () => subscription.remove();
  }, [abort]);

  useEffect(() => {
    if (!speech || !available) return;
    const subscriptions = [
      speech.addListener('start', () => {
        const session = current.current;
        if (!session?.invoked || phaseRef.current !== 'starting') return;
        if (!usable(session)) { abort(false); return; }
        clearTimeout(session.stopTimer);
        setElapsed(0);
        updatePhase('recording');
        if (useSettingsStore.getState().workoutHapticsEnabled) {
          void impactAsync(ImpactFeedbackStyle.Light).catch(() => undefined);
        }
      }),
      speech.addListener('result', event => {
        const session = current.current;
        if (!session?.invoked || !usable(session) || session.cancelled || session.discard) return;
        const text = event.results[0]?.transcript.trim();
        if (!text) return;
        session.partial = event.isFinal ? '' : text;
        if (event.isFinal) session.final = joinCoachDraft(session.final, text);
        latest.current.onDraft(joinCoachDraft(session.base, session.final, session.partial));
      }),
      speech.addListener('volumechange', ({ value }) => {
        if (phaseRef.current === 'recording') {
          level.value = withTiming(Math.min(1, Math.max(0, (value + 2) / 12)), { duration: 90 });
        }
      }),
      speech.addListener('error', event => {
        const session = current.current;
        if (!session?.invoked || session.cancelled || session.discard) return;
        session.failed = true;
        session.sendOnEnd = false;
        if (usable(session)) setNotice(event.error === 'no-speech' || event.error === 'speech-timeout'
          ? 'No words picked up. Your draft is still here.'
          : 'Voice input stopped. Your draft is still here.');
        clearTimeout(session.stopTimer);
        session.stopTimer = setTimeout(() => {
          try { speech.abort(); } catch { /* Finish even if the speech service is unavailable. */ }
          finish(session, false);
        }, 1500);
        updatePhase('stopping');
      }),
      speech.addListener('end', () => {
        const session = current.current;
        if (session?.invoked) finish(session, true);
      }),
    ];
    return () => {
      abort(false);
      subscriptions.forEach(subscription => subscription.remove());
    };
  }, [abort, finish, level, updatePhase, usable]);

  useEffect(() => {
    if (phase !== 'recording') return;
    const began = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - began) / 1000)), 500);
    return () => clearInterval(timer);
  }, [phase]);

  async function start() {
    if (!speech || !available || current.current || !latest.current.enabled) return;
    const lease = captureOwnerLease(true);
    if (!lease) return;
    const session: Session = {
      base: latest.current.draft, final: '', partial: '', owner: latest.current.owner, lease,
      invoked: false, audioPrepared: false, discard: false, cancelled: false, sendOnEnd: false, failed: false,
    };
    current.current = session;
    setNotice(null);
    updatePhase('starting');
    try {
      const locale = getLocales()[0]?.languageTag ?? 'en-US';
      const hasOfflineSpeech = iosAudio
        ? iosAudio.supportsOfflineSpeech(locale)
        : speech.supportsOnDeviceRecognition() && speech.isRecognitionAvailable();
      if (!hasOfflineSpeech) {
        setNotice('On-device voice input is unavailable. You can still type your message.');
        finish(session, false);
        return;
      }
      const permission = await speech.requestMicrophonePermissionsAsync();
      if (current.current !== session || !usable(session)) { finish(session, false); return; }
      if (!permission.granted) {
        setNotice(permission.canAskAgain
          ? 'Allow microphone access to use voice input.'
          : 'Enable microphone access for StrideOS in Settings to use voice input.');
        finish(session, false);
        return;
      }
      const speechState = await speech.getStateAsync();
      if (current.current !== session || !usable(session)) { finish(session, false); return; }
      if (speechState !== 'inactive') {
        setNotice('Voice input is busy. Try again in a moment.');
        finish(session, false);
        return;
      }
      Keyboard.dismiss();
      if (iosAudio) {
        session.audioPrepared = true;
        iosAudio.prepareAudio(useSettingsStore.getState().workoutHapticsEnabled);
      }
      session.invoked = true;
      speech.start({
        lang: locale, interimResults: true, continuous: true, maxAlternatives: 1,
        requiresOnDeviceRecognition: true, addsPunctuation: true, recordingOptions: { persist: false },
        volumeChangeEventOptions: { enabled: true, intervalMillis: 100 },
      });
      session.stopTimer = setTimeout(() => {
        if (current.current !== session || phaseRef.current !== 'starting') return;
        setNotice('Voice input couldn’t start. Your draft is still here.');
        abort(false);
      }, 8000);
    } catch {
      if (current.current !== session) return;
      setNotice('Voice input couldn’t start. Your draft is still here.');
      if (session.invoked) abort(false);
      else finish(session, false);
    }
  }

  function stop(sendOnEnd = false) {
    const session = current.current;
    if (!speech || !session?.invoked || phaseRef.current !== 'recording') return;
    session.sendOnEnd = sendOnEnd;
    updatePhase('stopping');
    session.stopTimer = setTimeout(() => {
      if (current.current !== session) return;
      session.sendOnEnd = false;
      if (usable(session)) setNotice('Voice input took too long. Review your draft before sending.');
      try { speech.abort(); } catch { /* Keep the draft even if stopping fails. */ }
      finish(session, false);
    }, 6500);
    try { speech.stop(); } catch {
      clearTimeout(session.stopTimer);
      if (usable(session)) setNotice('Voice input stopped. Review your draft before sending.');
      session.sendOnEnd = false;
      try { speech.abort(); } catch { /* Keep the draft even if cancelling fails. */ }
      finish(session, false);
    }
  }

  return { available, phase, notice, elapsed, level, start, stop, discard: () => abort(true) };
}
