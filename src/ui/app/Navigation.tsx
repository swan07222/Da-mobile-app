import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { Account } from '../../services/api';
import { t, w } from '../../services/i18n';
import { navigation as navRef, type Stack, screensReady } from '../../services/notify';
import { keepScreens, keptScreens } from '../../services/place';
import type { Places } from '../../services/places';
import type { Check } from '../../services/update';
import { useMotion } from '../components/Motion';
import { MorePages } from '../screens/account/Links';
import { Pay } from '../screens/account/Pay';
import { Plan } from '../screens/account/Plan';
import { Privacy } from '../screens/account/Privacy';
import Brief from '../screens/briefs/Brief';
import Chat from '../screens/chat/Chat';
import Delivery from '../screens/client/Delivery';
import Package from '../screens/client/Package';
import Home from '../screens/home/Home';
import Guide from '../screens/site/Guide';
import SitePage from '../screens/site/SitePage';
import Video from '../screens/site/Video';
import { FindTask } from '../screens/tasks/FindTask';
import Task from '../screens/tasks/Task';
import Item from '../screens/work/Item';
import { c, dark, type } from '../theme';

const S = createNativeStackNavigator<Stack>();
const THEME = {
  dark,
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
    <NavigationContainer
      ref={navRef}
      onReady={screensReady}
      theme={THEME}
      // Android starts the screens again when the text size changes: back to the one that was open
      initialState={keptScreens()}
      onStateChange={keepScreens}
    >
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
            const { id, seq, shot } = p.route.params;
            return <Chat key={id} id={id} seq={seq} shot={shot} me={account.id} navigation={p.navigation} />;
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
        <S.Screen name="Item" options={({ route }) => ({ title: route.params.title })}>
          {p => <Item key={p.route.params.id} {...p.route.params} />}
        </S.Screen>
        <S.Screen name="Guide" options={({ route }) => ({ title: route.params.title })}>
          {p => <Guide key={p.route.params.id} id={p.route.params.id} />}
        </S.Screen>
        <S.Screen name="Package" options={({ route }) => ({ title: route.params.title })}>
          {p => <Package key={p.route.params.id} {...p.route.params} />}
        </S.Screen>
        <S.Screen name="Delivery" options={({ route }) => ({ title: route.params.title })}>
          {p => <Delivery key={p.route.params.id} {...p.route.params} />}
        </S.Screen>
        <S.Screen name="Pay" options={{ title: w('page.earnings.myEarnings') }}>
          {() => <Pay />}
        </S.Screen>
        <S.Screen name="Plan" options={{ title: w('page.plan.myPlan') }}>
          {() => <Plan />}
        </S.Screen>
        <S.Screen name="More" options={{ title: t.morePages }}>
          {() => <MorePages places={places} />}
        </S.Screen>
        <S.Screen name="Privacy" options={{ title: t.privacy }}>
          {() => <Privacy />}
        </S.Screen>
        <S.Screen name="Site" options={({ route }) => ({ title: route.params.title || t.appName })}>
          {p => <SitePage key={p.route.params.path} {...p.route.params} navigation={p.navigation} />}
        </S.Screen>
        <S.Screen
          name="Video"
          options={({ route }) => ({ title: route.params.title, contentStyle: { backgroundColor: '#000' } })}
        >
          {p => <Video key={p.route.params.path || p.route.params.uri} {...p.route.params} navigation={p.navigation} />}
        </S.Screen>
      </S.Navigator>
    </NavigationContainer>
  );
}
