// Sign-in, email verification and tasker applications share a single responsive form.
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { type Account, appVersion } from '../../../services/api';
import { t, w } from '../../../services/i18n';
import { KeyboardScreen } from '../../components';
import { CompanyLogo } from '../../components/CompanyLogo';
import { FestivalBanner } from '../../components/FestivalBanner';
import { useKeyboardOpen } from '../../hooks/useKeyboardOpen';
import { c, type } from '../../theme';
import { Showcase } from './Showcase';
import { firstStep, joinStep, mailCodeStep, twoFactorStep } from './signInSteps';
import { useSignIn } from './useSignIn';

/** notice: why the person is here again, when the platform ended the sign-in */
export default function SignIn({ onSignedIn, notice }: { onSignedIn: (a: Account) => void; notice: string }) {
  const keyboard = useKeyboardOpen();
  const { height, fontScale } = useWindowDimensions();
  // Keep the primary action above the fold on short displays and at larger type sizes.
  const compact = height < 680 * Math.max(fontScale, 1);
  const flow = useSignIn(onSignedIn, notice);
  const { scroll, mode, verify, pending } = flow;
  const body = pending
    ? twoFactorStep(flow)
    : verify
      ? mailCodeStep(flow, verify.sentTo)
      : mode === 'join'
        ? joinStep(flow)
        : firstStep(flow);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.surface }}>
      <KeyboardScreen>
        <ScrollView
          ref={scroll}
          contentContainerStyle={st.wrap}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <View style={st.form}>
            <View style={st.brand}>
              <CompanyLogo style={st.logo} accessibilityLabel={w('ui.Shell.siteName')} />
              <View style={st.product}>
                <Text style={st.productName}>{t.appName}</Text>
                <Text style={st.version}>v{appVersion}</Text>
              </View>
            </View>
            {!pending && !verify && mode !== 'join' && (
              <View style={{ marginBottom: compact ? 0 : 14, display: keyboard ? 'none' : 'flex' }}>
                <FestivalBanner>{!compact && <Showcase />}</FestivalBanner>
              </View>
            )}
            {body}
          </View>
        </ScrollView>
      </KeyboardScreen>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 22, paddingVertical: 18 },
  form: { maxWidth: 440, width: '100%' },
  brand: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 6,
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  logo: { width: 122, height: 36 },
  product: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'baseline' },
  productName: { fontSize: 15, letterSpacing: -0.4, color: c.ink, ...type(700, true) },
  version: { fontSize: 12, color: c.muted, ...type(400, true) },
});
