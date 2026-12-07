import { ActivityIndicator, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../theme';
import Icon, { type IconName } from './Icon';

type Variant = 'primary' | 'secondary' | 'tertiary' | 'danger';
type Size = 'sm' | 'md' | 'lg' | 'live' | 'icon';

type Props = {
  label: string;
  onPress: () => void;
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  trailingIcon?: IconName;
  disabled?: boolean;
  expanded?: boolean;
  busyLabel?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

export default function Button({
  label, onPress, variant = 'primary', size = 'md', icon, trailingIcon,
  disabled = false, expanded, busyLabel, style, accessibilityLabel,
}: Props) {
  const { colors: C, mode } = useTheme();
  const busy = Boolean(busyLabel);
  const unavailable = disabled || busy;
  const text = busyLabel ?? label;
  const primary = variant === 'primary';
  const danger = variant === 'danger';
  const dangerText = mode === 'dark' ? '#F1A89A' : C.critical;
  const fg = disabled && !busy ? C.disabledText
    : primary ? C.textOnAccent : danger ? dangerText : variant === 'tertiary' ? C.primary : C.text;

  return (
    <Pressable
      onPress={unavailable ? undefined : onPress}
      disabled={unavailable}
      accessibilityRole="button"
      accessibilityLabel={busy ? text : accessibilityLabel ?? label}
      accessibilityState={{ disabled: unavailable, busy, expanded }}
      style={({ pressed }) => [
        styles.button,
        sizeStyles[size],
        {
          backgroundColor: disabled && !busy ? C.disabledSurface
            : primary ? pressed ? C.accentPressed : C.accentPrimary
              : pressed ? (danger ? C.criticalDim : C.cardAlt) : 'transparent',
          borderColor: variant === 'secondary' || danger ? C.border : 'transparent',
        },
        style,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={fg} accessible={false} /> : icon ? <Icon name={icon} size={18} color={fg} /> : null}
      {size !== 'icon' ? <Text style={[styles.label, { color: fg }]}>{text}</Text> : null}
      {trailingIcon && !busy ? <Icon name={trailingIcon} size={18} color={fg} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, alignItems: 'center',
    justifyContent: 'center', flexDirection: 'row', gap: 8, borderWidth: 1,
  },
  label: { fontWeight: '600', fontSize: 16, flexShrink: 1, textAlign: 'center' },
});

const sizeStyles = StyleSheet.create({
  sm: { minHeight: 44, paddingHorizontal: 12 },
  md: { minHeight: 52 },
  lg: { minHeight: 52, paddingHorizontal: 20 },
  live: { minHeight: 60, paddingHorizontal: 16 },
  icon: { width: 44, minHeight: 44, paddingHorizontal: 0, borderRadius: 22 },
});
