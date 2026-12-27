// What else there is for this person, from the profile: their pay and plan, the guides of their projects, and the site's pages
// the app has no screen for (screens/site/SitePage.tsx).
import { ScrollView, Text, View } from 'react-native';
import { t, w } from '../../../services/i18n';
import { go, type Route, routeOf } from '../../../services/notify';
import type { Places, SitePage } from '../../../services/places';
import { words } from '../../components';
import { c } from '../../theme';
import { LinkRow, st } from './parts';

/** With more pages than this, they have a screen of their own */
const FEW = 8;

/** A page of the site: its own screen, or the page in the app under the menu's name for it */
function openPage(page: SitePage) {
  const route = routeOf(page.href);
  if (route) go(route.name === 'Site' ? { ...route, params: { ...route.params, title: page.name } } : route);
}

function Pages({ of }: { of: SitePage[] }) {
  return of.map((x, i) => (
    <LinkRow
      key={x.href}
      label={x.name}
      note={x.group === x.name || x.group === t.me ? '' : x.group}
      last={i === of.length - 1}
      onPress={() => openPage(x)}
    />
  ));
}

export function Links({ places }: { places: Places | null }) {
  if (!places) return null;
  const { projects, more } = places;
  const own: { label: string; note?: string; to: Route }[] = [];
  if (places.earnings) own.push({ label: w('page.earnings.myEarnings'), to: { name: 'Pay' } });
  if (places.plan) own.push({ label: w('page.plan.myPlan'), to: { name: 'Plan' } });
  for (const p of projects)
    own.push({ label: p.name, note: t.guide, to: { name: 'Guide', params: { id: p.id, title: p.name } } });
  const many = more.length > FEW;
  if (many) own.push({ label: t.morePages, note: String(more.length), to: { name: 'More' } });
  const listed = many ? [] : more;
  if (!own.length && !listed.length) return null;
  return (
    <View style={st.group}>
      {own.map((x, i) => (
        <LinkRow
          key={`${x.to.name}:${x.label}`}
          label={x.label}
          note={x.note}
          last={i === own.length - 1 && !listed.length}
          onPress={() => go(x.to)}
        />
      ))}
      <Pages of={listed} />
    </View>
  );
}

/** All of the site's other pages, under the headings of its menu */
export function MorePages({ places }: { places: Places | null }) {
  const groups = Map.groupBy(places?.more ?? [], x => x.group);
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: 32 }}>
      {[...groups].map(([name, pages]) => (
        <View key={name} style={{ gap: 6 }}>
          <Text accessibilityRole="header" style={words.h2}>
            {name}
          </Text>
          <View style={st.group}>
            {pages.map((x, i) => (
              <LinkRow key={x.href} label={x.name} last={i === pages.length - 1} onPress={() => openPage(x)} />
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}
