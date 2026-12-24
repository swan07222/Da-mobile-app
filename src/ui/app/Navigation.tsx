import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { Account } from '../../services/api';
import { t } from '../../services/i18n';
import { navigation as navRef, type Stack, screensReady } from '../../services/notify';
import type { Places } from '../../services/places';
import type { Check } from '../../services/update';
import { useMotion } from '../components/Motion';
import Brief from '../screens/briefs/Brief';
import Chat from '../screens/chat/Chat';
import Home from '../screens/home/Home';
import { FindTask } from '../screens/tasks/FindTask';
import Task from '../screens/tasks/Task';
import { c, type } from '../theme';

const S = createNativeStackNavigator<Stack>();
const THEME = {
  dark: false,
  colors: {
    primary: c.ink,
    background: c.bg,
    card: c.surface,
    text: c.text,
    border: c.line,
    notification: c.act,
  },
  fonts: {
    regular: { fontFamily: 'System', fontWeight: '400' },
    medium: { fontFamily: 'System', fontWeight: '500' },
    bold: { fontFamily: 'System', fontWeight: '600' },
    heavy: { fontFamily: 'System', fontWeight: '700' },
  },
} as const;

/** The signed-in app: the tabs, and the screens that open over them */
export function Navigation({
  account,
  places,
  briefs,
  signOut,
  onRequired,
}: {
  account: Account;
  places: Places | null;
  briefs: boolean;
  signOut: () => void;
  onRequired: (check: Check) => void;
}) {
  const motion = useMotion();
  return (
    <NavigationContainer ref={navRef} onReady={screensReady} theme={THEME}>
      <S.Navigator
        screenOptions={{
          animation: motion ? 'default' : 'none',
          headerTintColor: c.ink,
          headerShadowVisible: false,
          headerStyle: { backgroundColor: c.surface },
          headerTitleStyle: { ...type(700), color: c.text, fontSize: 18 },
          contentStyle: { backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.line },
        }}
      >
        <S.Screen name="Home" options={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
          {p => (
            <Home {...p} onRequired={onRequired} account={account} places={places} briefs={briefs} signOut={signOut} />
          )}
        </S.Screen>
        <S.Screen name="Chat" options={({ route }) => ({ title: route.params.title })}>
          {p => {
            const { id, seq } = p.route.params;
            return <Chat key={id} id={id} seq={seq} me={account.id} navigation={p.navigation} />;
          }}
        </S.Screen>
        <S.Screen name="Task" options={({ route }) => ({ title: route.params.title })}>
          {p => {
            const { org, id, tab } = p.route.params;
            const key = `${org}/${id}`;
            return org ? (
              <Task key={key} org={org} id={id} tab={tab} navigation={p.navigation} />
            ) : (
              <FindTask key={key} id={id} navigation={p.navigation} />
            );
          }}
        </S.Screen>
        <S.Screen name="Brief" options={{ title: t.briefsTab }}>
          {p => <Brief key={p.route.params.id} id={p.route.params.id} />}
        </S.Screen>
      </S.Navigator>
    </NavigationContainer>
  );
}
