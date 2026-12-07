import { useState } from 'react';
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LegacyBackControl } from '../../../src/components/layout/NavigationEscape';
import { usePageSafeAreaInsets } from '../../../src/components/layout/PageSafeAreaView';
import ListRow from '../../../src/components/ui/ListRow';
import { getSettingsGroups } from '../../../src/components/settings/settingsDirectory';
import { LAYOUT } from '../../../src/constants/layout';
import { billingIsConfigured } from '../../../src/lib/revenueCat';
import { useSettingsStore } from '../../../src/store/settingsStore';
import { useThemeMode } from '../../../src/store/themeStore';
import { useColors } from '../../../src/theme/useColors';

export default function SettingsScreen() {
  const C = useColors();
  const router = useRouter();
  const insets = usePageSafeAreaInsets();
  const [query, setQuery] = useState('');
  const mode = useThemeMode();
  const units = useSettingsStore(state => state.units);
  const liveActivitiesEnabled = useSettingsStore(state => state.liveActivitiesEnabled);
  const rowValues: Record<string, string | undefined> = {
    '/(tabs)/settings/appearance': `${mode === 'dark' ? 'Dark' : 'Light'} · ${units === 'metric' ? 'km/kg' : 'mi/lb'}`,
    '/(tabs)/settings/workout-intelligence': Platform.OS === 'ios'
      ? (liveActivitiesEnabled ? 'Live Activities on' : 'Live Activities off')
      : undefined,
  };
  const groups = getSettingsGroups(query, { includeDeveloper: __DEV__, billingConfigured: billingIsConfigured() });

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 6 }]}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.header}>
        <LegacyBackControl onBack={() => router.back()} />
        <Text accessibilityRole="header" style={[styles.title, { color: C.text }]}>Settings</Text>
      </View>

      <View style={[styles.search, { backgroundColor: C.card, borderColor: C.border }]}>
        <Ionicons name="search-outline" size={18} color={C.textMuted} />
        <TextInput
          accessibilityLabel="Search settings"
          placeholder="Find a setting"
          placeholderTextColor={C.textMuted}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={Keyboard.dismiss}
          style={[styles.input, { color: C.text }]}
        />
        {query.length > 0 ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Clear settings search" onPress={() => setQuery('')} style={styles.clear}>
            <Ionicons name="close-circle" size={18} color={C.textMuted} />
          </Pressable>
        ) : null}
      </View>

      {groups.map(group => (
        <View key={group.title} style={styles.group}>
          <Text accessibilityRole="header" style={[styles.groupTitle, { color: C.textMuted }]}>{group.title}</Text>
          {group.entries.map(entry => (
            <ListRow
              key={entry.title}
              title={entry.title}
              value={typeof entry.href === 'string' ? rowValues[entry.href] : undefined}
              showChevron
              style={styles.row}
              onPress={() => {
                Keyboard.dismiss();
                router.push(entry.href);
              }}
            />
          ))}
        </View>
      ))}

      {groups.length === 0 ? (
        <Text accessibilityLiveRegion="polite" style={[styles.empty, { color: C.textMuted }]}>No matching settings. Try “units,” “health,” or “reminders.”</Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 18, paddingBottom: LAYOUT.screenPadBottom },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  title: { flex: 1, fontSize: 34, fontFamily: 'CormorantGaramond_700Bold' },
  search: { minHeight: 48, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingRight: 4 },
  input: { flex: 1, minHeight: 46, fontSize: 16, paddingVertical: 9 },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  group: { marginTop: 22 },
  groupTitle: { fontSize: 13, fontWeight: '600', marginBottom: 3 },
  row: { paddingHorizontal: 0, minHeight: 48, borderWidth: 0, borderBottomWidth: StyleSheet.hairlineWidth, borderRadius: 0, backgroundColor: 'transparent' },
  empty: { fontSize: 14, lineHeight: 21, marginTop: 20 },
});
