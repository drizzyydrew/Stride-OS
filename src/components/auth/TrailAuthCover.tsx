import { useEffect, useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Animated, { cancelAnimation, Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import Button from '../ui/Button';

export function TrailAuthCover({ signIn, signUp }: { signIn: () => void; signUp: () => void }) {
  const insets = useSafeAreaInsets();
  const [paused, setPaused] = useState(false);
  const reduced = useReducedMotion();
  const position = useSharedValue(0);
  useEffect(() => {
    if (!reduced && !paused) {
      position.value = withRepeat(withTiming(1, { duration: 9000, easing: Easing.inOut(Easing.cubic) }), -1, true);
    }
    return () => cancelAnimation(position);
  }, [paused, position, reduced]);
  const imageStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(position.value, [0, 1], [0, 20]) },
      { translateY: interpolate(position.value, [0, 1], [0, -14]) },
      { scale: interpolate(position.value, [0, 1], [1.06, 1.47]) }],
  }));
  function showCredits() {
    void Linking.openURL('https://commons.wikimedia.org/wiki/File:Deschutes_River_Trail,_Bend_-_DPLA_-_f0c47cf26a1467a926a613e164f98562.jpg').catch(() => {});
  }
  return (
    <View style={[styles.root, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
      <Animated.View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, imageStyle]}>
        <Image source={require('../../../assets/images/deschutes-river-trail.jpg')} resizeMode="cover" style={styles.photo} />
      </Animated.View>
      <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs><LinearGradient id="cover" x1="0" x2="0" y1="0" y2="1">
          <Stop offset="0" stopColor="#111810" stopOpacity=".73" />
          <Stop offset=".32" stopColor="#161510" stopOpacity=".08" />
          <Stop offset=".51" stopColor="#171611" stopOpacity=".22" />
          <Stop offset=".81" stopColor="#171611" stopOpacity=".96" />
          <Stop offset="1" stopColor="#171611" />
        </LinearGradient></Defs>
        <Rect width="100%" height="100%" fill="url(#cover)" />
      </Svg>
      <View style={styles.top}>
        <Pressable accessibilityRole="link" accessibilityLabel="Deschutes River Trail photo credit by Gary Halvorson, Oregon State Archives, Creative Commons Attribution 4.0" onPress={showCredits} style={styles.credit}>
          <Text style={styles.tag}>Deschutes River Trail · Bend, OR</Text>
        </Pressable>
        {!reduced && <Pressable accessibilityRole="button" accessibilityLabel={paused ? 'Play scene' : 'Pause scene'} style={styles.motion} onPress={() => setPaused(value => !value)}>
          <Ionicons name={paused ? 'play' : 'pause'} size={20} color="#faf2e7" />
        </Pressable>}
      </View>
      <View style={styles.words}>
        <View style={styles.brand}>
          <Svg viewBox="0 0 35 23" width={33} height={22} accessible={false}>
            {['#8b927c', '#dcc0a7', '#5e7e92'].map((color, i) => <Path key={color} d={`M${3 + 10.8 * i} 4 l7.5 7.5 -7.5 7.5`} fill="none" stroke={color} strokeWidth={4.4} strokeLinecap="round" strokeLinejoin="round" />)}
          </Svg>
          <Text style={styles.brandName}>StrideOS</Text>
        </View>
        <Text accessibilityRole="header" style={styles.title}>Find Your Stride.</Text>
        <Text style={styles.subtitle}>A personalized training program that adapts to your lifestyle.</Text>
        <Button label="Create account" onPress={signUp} />
        <Button label="Sign in" variant="secondary" onPress={signIn} />
        <Text style={styles.creditLine}>Photo by Gary Halvorson, Oregon State Archives · CC BY 4.0 · animated crop</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#171611', overflow: 'hidden', paddingHorizontal: 20, justifyContent: 'space-between' },
  photo: { width: '100%', height: '100%' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 9 },
  credit: { minHeight: 44, justifyContent: 'center', flexShrink: 1 },
  tag: { color: '#faf2e7', fontSize: 12, fontWeight: '700', textShadowColor: '#000', textShadowRadius: 4 },
  motion: { height: 44, width: 44, borderRadius: 22, borderWidth: 1, borderColor: '#f1ece2', alignItems: 'center', justifyContent: 'center' },
  words: { gap: 10 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandName: { color: '#faf2e7', fontSize: 19, fontWeight: '800' },
  title: { color: '#faf2e7', fontFamily: 'Georgia', fontSize: 49, lineHeight: 51, letterSpacing: -1.8, maxWidth: 260 },
  subtitle: { color: '#faf2e7', fontSize: 16, lineHeight: 23, marginBottom: 5, maxWidth: 328 },
  creditLine: { color: '#d7cab9', fontSize: 10, lineHeight: 14 },
});
