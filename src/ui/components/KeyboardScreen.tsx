import type React from 'react';
import { KeyboardAvoidingView, type ViewStyle } from 'react-native';

/**
 * Keeps a screen's fields above the keyboard on both platforms. Android draws the app edge to edge, so the window is no
 * longer made smaller for the keyboard (adjustResize): the screen itself makes room, as on iPhone.
 * offset: how far the screen starts below the top of the phone's screen (the header's height, for a stack screen).
 */
export function KeyboardScreen({
  children,
  offset = 0,
  style,
}: {
  children: React.ReactNode;
  offset?: number;
  style?: ViewStyle;
}) {
  return (
    <KeyboardAvoidingView style={[{ flex: 1 }, style]} behavior="padding" keyboardVerticalOffset={offset}>
      {children}
    </KeyboardAvoidingView>
  );
}
