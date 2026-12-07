import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useActivityStore } from '../../store/activityStore';
import { useGearStore } from '../../store/gearStore';
import { useIntegrationsStore } from '../../store/integrationsStore';
import { useOnboardingStore } from '../../store/onboardingStore';
import { useColors } from '../../theme/useColors';
import RecoverableModal from '../ui/RecoverableModal';
import Button from '../ui/Button';

export function useProfileChecklist() {
  const data = useOnboardingStore(s => s.data);
  const complete = useOnboardingStore(s => s.onboardingComplete);
  const hasGearPhoto = useGearStore(s => s.shoes.some(shoe => Boolean(shoe.imageUri)));
  const health = useIntegrationsStore(s => s.healthKitEnabled);
  const hasWorkout = useActivityStore(s => s.activities.some(item => item.status === 'completed' && item.source !== 'healthkit'));
  const imported = useActivityStore(s => s.activities.some(item => item.source === 'healthkit'));
  const tasks = [
    { title: 'Add a profile photo', done: Boolean(data.profilePhotoUri), route: '/(tabs)/profile' },
    { title: 'Add a photo of your running shoes', done: hasGearPhoto, route: '/(tabs)/more/gear' },
    { title: 'Connect Apple Health', done: health, route: '/(tabs)/settings' },
    { title: 'Restore past workouts', done: imported || Boolean(data.profileChecklistRestoredHealth), route: '/(tabs)/settings' },
    { title: 'Finish your first run or workout', done: hasWorkout, route: '/(tabs)/activity/start' },
    { title: 'Create an activity card to share', done: Boolean(data.profileChecklistSharedActivity), route: '/(tabs)/activity-log' },
    { title: 'Invite a friend', done: Boolean(data.profileChecklistSharedInvite), route: '/(tabs)/more/invite' },
  ] as const;
  const finished = tasks.filter(task => task.done).length;
  return { tasks, finished, pending: complete && finished < tasks.length, dismissed: Boolean(data.profileChecklistDismissed) };
}

export default function ProfileChecklist({ compact = false }: { compact?: boolean }) {
  const C = useColors();
  const { tasks, finished, pending, dismissed } = useProfileChecklist();
  const [open, setOpen] = useState(false);
  if (!pending) return null;
  if (compact !== dismissed) return null;
  function hide() {
    Alert.alert('Move profile checklist?', 'You can still open it from the More list.', [
      { text: 'Keep here', style: 'cancel' },
      { text: 'Move to list', onPress: () => {
        useOnboardingStore.getState().updateData({ profileChecklistDismissed: true });
        setOpen(false);
      } },
    ]);
  }
  return <>
    <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
      <Pressable style={styles.heading} accessibilityRole="button" onPress={() => setOpen(true)}>
        <Text style={[styles.title, { color: C.text }]}>{dismissed ? 'Profile checklist' : 'Complete your profile'}</Text>
        <Text style={{ color: C.textMuted }}>{finished} of {tasks.length} complete</Text>
      </Pressable>
      {!dismissed && <Pressable style={styles.close} accessibilityRole="button" accessibilityLabel="Move profile checklist to the list" onPress={hide}>
        <Ionicons name="close" size={20} color={C.textMuted} />
      </Pressable>}
    </View>
    <RecoverableModal visible={open} onRequestClose={() => setOpen(false)}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={[styles.title, { color: C.text }]}>Complete your profile</Text>
        <Text style={{ color: C.textMuted }}>{finished} of {tasks.length} complete · All tasks are optional.</Text>
        {tasks.map(task => <Pressable accessibilityRole="button" accessibilityState={{ checked: task.done }}
          key={task.title} style={[styles.task, { borderColor: C.border }]} onPress={() => {
            setOpen(false);
            router.push(task.route as never);
          }}>
          <Ionicons name={task.done ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={C.primary} />
          <Text style={[styles.label, { color: C.text }]}>{task.title}</Text>
          <Ionicons name="chevron-forward" size={16} color={C.textMuted} />
        </Pressable>)}
        <Button label="Keep for later" variant="secondary" onPress={() => setOpen(false)} />
      </ScrollView>
    </RecoverableModal>
  </>;
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: 1, flexDirection: 'row', alignItems: 'center', marginBottom: 15 },
  heading: { flex: 1, gap: 4, padding: 14 },
  title: { fontSize: 18, fontWeight: '700' },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  task: { borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: 10 },
  label: { flex: 1, fontSize: 15 },
});
