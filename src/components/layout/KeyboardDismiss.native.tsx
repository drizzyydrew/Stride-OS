import type { PropsWithChildren } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { KeyboardProvider, KeyboardToolbar } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';

function DismissToolbar() {
  const { left, right } = useSafeAreaInsets();
  const toolbar = <KeyboardToolbar doneText="Done" showArrows={false} insets={{ left, right }} />;
  return Platform.OS === 'ios'
    ? (
      <FullWindowOverlay unstable_accessibilityContainerViewIsModal={false}>
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">{toolbar}</View>
      </FullWindowOverlay>
    )
    : toolbar;
}

export default function KeyboardDismiss({ children }: PropsWithChildren) {
  return (
    <KeyboardProvider statusBarTranslucent navigationBarTranslucent>
      {children}
      <DismissToolbar />
    </KeyboardProvider>
  );
}
