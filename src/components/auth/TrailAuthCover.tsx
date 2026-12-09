import { useEffect, useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Animated, { cancelAnimation, Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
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
      <View style={styles.top}>
        <Pressable accessibilityRole="link" accessibilityLabel="Deschutes River Trail photo credit by Gary Halvorson, Oregon State Archives, Creative Commons Attribution 4.0" onPress={showCredits} style={styles.credit}>
          <Text style={styles.tag}>Deschutes River Trail · Bend, OR</Text>
        </Pressable>
        {!reduced && <Pressable accessibilityRole="button" accessibilityLabel={paused ? 'Play scene' : 'Pause scene'} style={styles.motion} onPress={() => setPaused(value => !value)}>
          <Ionicons name={paused ? 'play' : 'pause'} size={20} color="#171611" />
        </Pressable>}
      </View>
      <View style={styles.words}>
        <View style={styles.headlineTint}>
        <View style={styles.brand}>
          <Svg viewBox="0 0 35 23" width={33} height={22} accessible={false}>
            {['#8b927c', '#dcc0a7', '#5e7e92'].map((color, i) => <Path key={color} d={`M${3 + 10.8 * i} 4 l7.5 7.5 -7.5 7.5`} fill="none" stroke={color} strokeWidth={4.4} strokeLinecap="round" strokeLinejoin="round" />)}
          </Svg>
          <Text style={styles.brandName}>StrideOS</Text>
        </View>
        <Text accessibilityRole="header" style={styles.title}>Find Your Stride.</Text>
        <Text style={styles.subtitle}>A personalized training program that adapts to your lifestyle.</Text>
        </View>
        <Button label="Create account" onPress={signUp} />
        <Pressable accessibilityRole="button" onPress={signIn}
          style={({ pressed }) => [styles.signIn, pressed && styles.signInPressed]}>
          <Text style={styles.signInLabel}>Sign in</Text>
        </Pressable>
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
  tag: { alignSelf: 'flex-start', color: '#171611', backgroundColor: '#fff9ede6', paddingVertical: 4, paddingHorizontal: 7, borderRadius: 5, fontSize: 12, fontWeight: '700' },
  motion: { height: 44, width: 44, borderRadius: 22, borderWidth: 1, borderColor: '#171611', backgroundColor: '#fff9ede6', alignItems: 'center', justifyContent: 'center' },
  words: { gap: 10 },
  headlineTint: { gap: 8, borderRadius: 13, padding: 11, backgroundColor: 'rgba(255,249,237,0.82)', alignSelf: 'flex-start' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandName: { color: '#171611', fontSize: 19, fontWeight: '800' },
  title: { color: '#171611', fontFamily: 'Georgia', fontSize: 49, lineHeight: 51, letterSpacing: -1.8, maxWidth: 260 },
  subtitle: { color: '#171611', fontSize: 16, lineHeight: 23, marginBottom: 5, maxWidth: 328 },
  signIn: { minHeight: 52, borderWidth: 1, borderColor: '#171611', backgroundColor: 'rgba(255,249,237,0.82)', borderRadius: 12, padding: 12, alignItems: 'center', justifyContent: 'center' },
  signInPressed: { backgroundColor: '#eee1cb' },
  signInLabel: { color: '#171611', fontWeight: '700', fontSize: 16 },
  creditLine: { color: '#171611', backgroundColor: '#fff9ede6', alignSelf: 'flex-start', borderRadius: 4, padding: 4, fontSize: 11, lineHeight: 15 },
});
