// Model3D mobile app: the app's own screens for chat (with translation and files), tasks (take, download, upload
// results), briefs (feedback and samples) and the person's account. It talks to the platform's API and reads the platform's
// pages as data (X-M3D-Page: 1). A page it has no screen for opens in it as the site shows it, signed in (screens/site/
// SitePage.tsx). Signs in or joins as an app (tokens in secure storage), keeps a live connection while open, registers for phone
// notifications when the person wants them, and offers updates published on the platform (Android).
// The places it offers are the ones the website's menu gives the person (src/services/places.ts); the look is the website's (src/ui/theme.ts).
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import type React from 'react';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import {
  SafeAreaInsetsContext,
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { loadSite } from './src/services/config';
import { t } from './src/services/i18n';
import { consent } from './src/services/privacy';
import { watchUpdates } from './src/services/update';
import { Navigation } from './src/ui/app/Navigation';
import { useAppearance } from './src/ui/app/useAppearance';
import { usePlaces } from './src/ui/app/usePlaces';
import { useRequiredUpdate } from './src/ui/app/useRequiredUpdate';
import { useSession } from './src/ui/app/useSession';
import { Empty, MenuHost } from './src/ui/components';
import { Launch } from './src/ui/components/Feedback';
import { MotionProvider } from './src/ui/components/Motion';
import Recovery from './src/ui/components/Recovery';
import Password from './src/ui/screens/account/Password';
import { AskConsent } from './src/ui/screens/account/Privacy';
import SignIn from './src/ui/screens/account/SignIn';
import { RequiredUpdate } from './src/ui/screens/account/updates';
import Waiting from './src/ui/screens/account/Waiting';
import { c, dark, FONTS } from './src/ui/theme';

/**
 * The screens, with a bar under them while nothing is reachable. The bar then covers the phone's own bar at the foot, so the
 * screens above leave no room for it (no blank strip under their tabs)
 */
function AboveBar({ offline, children }: { offline: boolean; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <>
      <SafeAreaInsetsContext.Provider value={offline ? { ...insets, bottom: 0 } : insets}>
        <View style={{ flex: 1 }}>{children}</View>
      </SafeAreaInsetsContext.Provider>
      {offline && (
        <SafeAreaView edges={['bottom']} style={{ padding: 8, backgroundColor: c.warnSoft }}>
          <Text style={{ color: c.warn, textAlign: 'center' }}>{t.offlineBar}</Text>
        </SafeAreaView>
      )}
    </>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts(FONTS);
  // Nothing is sent or asked of the platform before this person agreed to how the app uses information
  const [agreed, setAgreed] = useState(() => !!consent());
  const { state, account, ended, reachable, signedIn, signOut, restore, failed } = useSession();
  const { required, setRequired, askUpdate, recall } = useRequiredUpdate();
  const waiting = Boolean(account?.status && account.status !== 'active');
  const active = state === 'in' && !!account && !required && !waiting && !account.mustSetPassword;
  useAppearance(active);
  const { places, views } = usePlaces(active ? account : null, !!account);

  useEffect(() => {
    if (!agreed) return;
    const check = () => askUpdate().catch(() => {});
    const stopUpdates = watchUpdates(check);
    (async () => {
      await loadSite();
      await recall();
      await Promise.all([restore(), check()]);
    })().catch(failed);
    return stopUpdates;
  }, [agreed, askUpdate, recall, restore, failed]);

  let body: React.ReactNode;
  if (!fontsLoaded && !fontError) body = <Launch />;
  else if (!agreed) body = <AskConsent done={() => setAgreed(true)} />;
  else if (required) body = <RequiredUpdate rel={required.latest} retry={askUpdate} />;
  else if (state === 'loading') body = <Launch />;
  else if (state === 'signOutFailed') body = <Empty title={t.signOutIncomplete} action={t.retry} onAction={signOut} />;
  else if (state === 'retry') body = <Empty title={t.network} action={t.retry} onAction={restore} />;
  else if (state === 'out' || !account) body = <SignIn onSignedIn={signedIn} notice={ended ? t.signedOut : ''} />;
  else if (waiting) body = <Waiting account={account} onChange={signedIn} signOut={signOut} />;
  else if (account.mustSetPassword) body = <Password account={account} done={signedIn} signOut={signOut} />;
  else
    body = (
      <Navigation
        account={account}
        places={places}
        views={views}
        onAccount={signedIn}
        signOut={signOut}
        onRequired={setRequired}
      />
    );
  return (
    <SafeAreaProvider style={{ backgroundColor: c.bg }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <AboveBar offline={!required && state === 'in' && !reachable}>
        <MotionProvider>
          <Recovery key={required ? 'required' : state}>{body}</Recovery>
          {!required && state === 'in' && <MenuHost />}
        </MotionProvider>
      </AboveBar>
    </SafeAreaProvider>
  );
}
