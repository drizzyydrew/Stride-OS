import { useEffect } from 'react';
import { AppState } from 'react-native';
import { notificationAsync, NotificationFeedbackType } from 'expo-haptics';
import { captureOwnerLease, ownerLeaseIsCurrent } from '../../lib/localDataOwner';
import { useActiveStrengthSessionStore } from '../../store/activeStrengthSessionStore';
import { useSettingsStore } from '../../store/settingsStore';

export default function StrengthRestFeedback() {
  const timer = useActiveStrengthSessionStore(state => state.restTimer);
  useEffect(() => {
    const owner = captureOwnerLease();
    if (!timer || !ownerLeaseIsCurrent(owner) || timer.endsAt <= Date.now()) return;
    const id = setTimeout(() => {
      const { restTimer, session, completionRequestedAt } = useActiveStrengthSessionStore.getState();
      const { strengthRestTimerEnabled, workoutHapticsEnabled } = useSettingsStore.getState();
      if (AppState.currentState !== 'active' || !ownerLeaseIsCurrent(owner)
        || completionRequestedAt || session?.workoutInstanceId !== timer.workoutId
        || restTimer?.endsAt !== timer.endsAt || restTimer.setId !== timer.setId
        || !strengthRestTimerEnabled || !workoutHapticsEnabled) return;
      void notificationAsync(NotificationFeedbackType.Success).catch(() => undefined);
    }, timer.endsAt - Date.now());
    return () => clearTimeout(id);
  }, [timer]);
  return null;
}
