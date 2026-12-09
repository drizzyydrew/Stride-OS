import { View, Text } from 'react-native';
import ChoiceDisclosure from '../ui/ChoiceDisclosure';
import { useColors } from '../../theme/useColors';
import type { StoryIllustration } from '../../utils/shareEverydayEquivalent';

export default function StoryIllustrationPicker({ value, routeAvailable, everydayAvailable, onChange }: {
  value: StoryIllustration; routeAvailable: boolean; everydayAvailable: boolean;
  onChange: (value: StoryIllustration) => void;
}) {
  const C = useColors();
  const options: { value: StoryIllustration; label: string }[] = [{ value: 'none', label: 'None' }];
  if (routeAvailable) options.push({ value: 'route', label: 'Route' });
  if (everydayAvailable) options.push({ value: 'everyday', label: 'Everyday equivalent' });
  return <View style={{ gap: 6 }}>
    <ChoiceDisclosure label="Story illustration" value={value} options={options} onChange={onChange} />
    <Text style={{ color: C.textMuted, fontSize: 12, lineHeight: 17 }}>Choose one illustration. Route and Everyday equivalent use the same space.</Text>
  </View>;
}
