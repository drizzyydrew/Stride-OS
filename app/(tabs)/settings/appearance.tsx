import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LegacyBackControl } from '../../../src/components/layout/NavigationEscape';
import { usePageSafeAreaInsets } from '../../../src/components/layout/PageSafeAreaView';
import { LAYOUT } from '../../../src/constants/layout';
import { useSettingsStore, type ExperienceMode, type UnitSystem } from '../../../src/store/settingsStore';
import { useThemeStore } from '../../../src/store/themeStore';
import type { ThemeMode } from '../../../src/theme/colors';
import { useColors } from '../../../src/theme/useColors';

function AppearanceChoice<T extends string>({ title, value, options, onChange }: {
  title: string;
  value: T;
  options: readonly { label: string; value: T }[];
  onChange: (value: T) => void;
}) {
  const C = useColors();
  return (
    <View style={[styles.setting, { borderColor: C.border }]}>
      <Text accessibilityRole="header" style={[styles.label, { color: C.text }]}>{title}</Text>
      <View style={[styles.options, { backgroundColor: C.cardAlt }]}>
        {options.map(option => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={`${title}, ${option.label}`}
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(option.value)}
              style={({ pressed }) => [
                styles.option,
                selected && { backgroundColor: C.primaryDim },
                pressed && { opacity: 0.75 },
              ]}
            >
              <Text style={[styles.optionLabel, { color: selected ? C.primary : C.textMuted }]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function SettingsAppearanceScreen() {
  const C = useColors();
  const router = useRouter();
  const insets = usePageSafeAreaInsets();
  const { mode, setMode } = useThemeStore();
  const { units, setUnits, experienceMode, setExperienceMode } = useSettingsStore();

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 6 }]}
    >
      <View style={styles.header}>
        <LegacyBackControl onBack={() => router.back()} />
        <Text accessibilityRole="header" style={[styles.title, { color: C.text }]}>Appearance</Text>
      </View>
      <AppearanceChoice<ThemeMode>
        title="Theme"
        value={mode}
        options={[{ label: 'Dark', value: 'dark' }, { label: 'Light', value: 'light' }]}
        onChange={setMode}
      />
      <AppearanceChoice<UnitSystem>
        title="Units"
        value={units}
        options={[{ label: 'mi/lb', value: 'imperial' }, { label: 'km/kg', value: 'metric' }]}
        onChange={setUnits}
      />
      <AppearanceChoice<ExperienceMode>
        title="Detail level"
        value={experienceMode}
        options={[
          { label: 'Simple', value: 'simple' },
          { label: 'Balanced', value: 'balanced' },
          { label: 'Detailed', value: 'data_rich' },
        ]}
        onChange={setExperienceMode}
      />
      <Text style={[styles.caption, { color: C.textMuted }]}>Choose how much training detail appears by default.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 18, paddingBottom: LAYOUT.screenPadBottom },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  title: { flex: 1, fontSize: 34, fontFamily: 'CormorantGaramond_700Bold' },
  setting: { gap: 10, paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  label: { fontSize: 16, fontWeight: '700' },
  options: { flexDirection: 'row', flexWrap: 'wrap', borderRadius: 12, gap: 4, padding: 4 },
  option: { flexGrow: 1, flexBasis: 86, justifyContent: 'center', minHeight: 44, borderRadius: 9, paddingHorizontal: 8, paddingVertical: 6 },
  optionLabel: { fontSize: 14, fontWeight: '700', textAlign: 'center' },
  caption: { fontSize: 13, lineHeight: 19, marginTop: 12 },
});
