import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { Account } from '../../services/api';
import { t, w } from '../../services/i18n';
import { navigation as navRef, type Stack, screensReady } from '../../services/notify';
import { keepScreens, keptScreens } from '../../services/place';
import type { Places } from '../../services/places';
import type { Check } from '../../services/update';
import type { RoleMenu } from '../../services/views';
import { useMotion } from '../components/Motion';
import { Announcements } from '../screens/account/Announcements';
import { MorePages } from '../screens/account/Links';
import { Pay } from '../screens/account/Pay';
import { Plan } from '../screens/account/Plan';
import { Privacy } from '../screens/account/Privacy';
import { Settings } from '../screens/account/Settings';
import Brief from '../screens/briefs/Brief';
import Chat from '../screens/chat/Chat';
import Delivery from '../screens/client/Delivery';
import Package from '../screens/client/Package';
import Home from '../screens/home/Home';
import Project from '../screens/projects/Project';
import ProjectEdit from '../screens/projects/ProjectEdit';
import Projects from '../screens/projects/Projects';
import Guide from '../screens/site/Guide';
import SitePage from '../screens/site/SitePage';
import Video from '../screens/site/Video';
import Checklist from '../screens/start/Checklist';
import { FindTask } from '../screens/tasks/FindTask';
import Task from '../screens/tasks/Task';
import Team from '../screens/teams/Team';
import Teams from '../screens/teams/Teams';
import Trials from '../screens/trials/Trials';
import Item from '../screens/work/Item';
import { c, dark, fs, type } from '../theme';
import { useView } from './useView';

const S = createNativeStackNavigator<Stack>();
const THEME = {
  dark,
  colors: {
    primary: c.ink,
    background: c.bg,
    card: c.surface,
    text: c.text,
    border: c.line,
    notification: c.red,
  },
  fonts: {
    regular: { fontFamily: 'System', fontWeight: '400' },
    medium: { fontFamily: 'System', fontWeight: '500' },
    bold: { fontFamily: 'System', fontWeight: '600' },
    heavy: { fontFamily: 'System', fontWeight: '700' },
  },
} as const;

/** The title comes with the step that opens the screen */
const titled = ({ route }: { route: { params: { title: string } } }) => ({ title: route.params.title });

/** The signed-in app: the tabs, and the screens that open over them */
export function Navigation({
  account,
  places,
  views,
  onAccount,
  signOut,
  onRequired,
}: {
  account: Account;
  places: Places | null;
  views: RoleMenu[];
  onAccount: (a: Account) => void;
  signOut: () => void;
  onRequired: (check: Check) => void;
}) {
  const motion = useMotion();
  const role = useView(account, places, views);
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
          headerTitleStyle: { ...type(700), color: c.text, fontSize: fs.lg },
          contentStyle: { backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.line },
        }}
      >
        <S.Screen name="Home" options={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
          {p => (
            <Home {...p} onRequired={onRequired} account={account} places={places} role={role} onAccount={onAccount} />
          )}
        </S.Screen>
        <S.Screen name="Chat" options={titled}>
          {p => {
            const { id, seq, shot } = p.route.params;
            return <Chat key={id} id={id} seq={seq} shot={shot} me={account.id} navigation={p.navigation} />;
          }}
        </S.Screen>
        <S.Screen name="Task" options={titled}>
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
        <S.Screen name="Item" options={titled}>
          {p => <Item key={p.route.params.id} {...p.route.params} />}
        </S.Screen>
        <S.Screen name="Guide" options={titled}>
          {p => <Guide key={p.route.params.id} id={p.route.params.id} />}
        </S.Screen>
        <S.Screen name="Package" options={titled}>
          {p => <Package key={p.route.params.id} {...p.route.params} />}
        </S.Screen>
        <S.Screen name="Delivery" options={titled}>
          {p => <Delivery key={p.route.params.id} {...p.route.params} />}
        </S.Screen>
        <S.Screen name="Pay" options={{ title: w('page.earnings.myEarnings') }}>
          {() => <Pay />}
        </S.Screen>
        <S.Screen name="Plan" options={{ title: w('page.plan.myPlan') }}>
          {() => <Plan />}
        </S.Screen>
        <S.Screen name="Announcements" options={{ title: w('ui.Bell.announcements') }}>
          {() => <Announcements />}
        </S.Screen>
        <S.Screen name="More" options={{ title: t.morePages }}>
          {() => <MorePages places={role.places} />}
        </S.Screen>
        <S.Screen name="Privacy" options={{ title: t.privacy }}>
          {() => <Privacy />}
        </S.Screen>
        <S.Screen name="Settings" options={{ title: t.settings }}>
          {() => <Settings signOut={signOut} onRequired={onRequired} />}
        </S.Screen>
        <S.Screen name="Teams" options={{ title: t.teams.title }}>
          {() => <Teams />}
        </S.Screen>
        <S.Screen name="Team" options={titled}>
          {p => <Team key={p.route.params.id} id={p.route.params.id} account={account} />}
        </S.Screen>
        <S.Screen name="Trials" options={{ title: t.trials.title }}>
          {() => <Trials />}
        </S.Screen>
        <S.Screen name="Checklist" options={{ title: '' }}>
          {p => <Checklist navigation={p.navigation} />}
        </S.Screen>
        <S.Screen name="Projects" options={{ title: t.hall.title }}>
          {() => <Projects />}
        </S.Screen>
        <S.Screen name="Project" options={({ route }) => ({ title: route.params.title || t.hall.title })}>
          {p => <Project key={p.route.params.id} id={p.route.params.id} onDeleted={p.navigation.goBack} />}
        </S.Screen>
        <S.Screen name="ProjectEdit" options={({ route }) => ({ title: route.params.id ? t.hall.edit : t.hall.post })}>
          {p => (
            <ProjectEdit
              key={p.route.params.id}
              id={p.route.params.id}
              saved={(id, title) =>
                p.route.params.id ? p.navigation.goBack() : p.navigation.replace('Project', { id, title })
              }
            />
          )}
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
