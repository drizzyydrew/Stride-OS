import { useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking } from 'react-native';
import { useAuthStore } from '../../store/authStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useSubscriptionStore } from '../../store/subscriptionStore';
import { captureOwnerLease, ownerLeaseIsCurrent } from '../../lib/localDataOwner';

const FIVE_DAYS = 5 * 24 * 60 * 60 * 1000;

export default function TrialReminder() {
  const owner = useAuthStore(state => state.user?.id);
  const trial = useSubscriptionStore(state => state.owner === owner && !state.error && !state.isLoading ? state.renewingTrial : null);
  const dismissed = useSettingsStore(state => state.dismissedTrialExpiry);
  const [now, setNow] = useState(Date.now);
  const displayed = useRef<number | null>(null);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') setNow(Date.now());
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!trial || displayed.current === trial.expiresAt || dismissed === trial.expiresAt || now >= trial.expiresAt) return;
    const due = trial.startsAt + FIVE_DAYS;
    if (due >= trial.expiresAt) return;
    if (now < due) {
      const timer = setTimeout(() => setNow(Date.now()), Math.min(due - now, 2147483647));
      return () => clearTimeout(timer);
    }
    if (AppState.currentState !== 'active') return;
    const lease = captureOwnerLease(true);
    if (!lease || lease.ownerUserId !== owner) return;
    displayed.current = trial.expiresAt;
    const expires = new Date(trial.expiresAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
    const dismiss = () => {
      if (ownerLeaseIsCurrent(lease)) useSettingsStore.setState({ dismissedTrialExpiry: trial.expiresAt });
    };
    Alert.alert('Your StrideOS Pro trial', `Your trial ends on ${expires}. To avoid renewal, cancel in Apple Subscriptions at least 24 hours before it ends.`, [
      { text: 'Done', style: 'cancel', onPress: dismiss },
      { text: 'Manage trial', onPress: () => {
        if (!ownerLeaseIsCurrent(lease)) return;
        dismiss();
        void Linking.openURL('https://apps.apple.com/account/subscriptions').catch(() => undefined);
      } },
    ]);
  }, [trial, owner, dismissed, now]);
  return null;
}
