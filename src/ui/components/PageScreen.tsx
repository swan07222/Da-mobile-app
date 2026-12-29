import { useHeaderHeight } from '@react-navigation/elements';
import { type ComponentRef, type ReactNode, useEffect, useRef } from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../../services/i18n';
import type { SitePage } from '../hooks/usePageData';
import { c } from '../theme';
import { Empty, Stale } from './Feedback';
import { Said } from './JobLine';
import { KeyboardScreen } from './KeyboardScreen';

/** A page of the site (ui/hooks/useSitePage.ts) on a screen: while it loads, what went wrong, and what the last step did */
export function PageScreen<T>({ of, children }: { of: SitePage<T>; children: (d: T) => ReactNode }) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  // Said at the top, whatever button further down asked for it
  useEffect(() => {
    if (of.said) scroll.current?.scrollTo({ y: 0, animated: true });
  }, [of.said]);
  if (!of.d)
    return of.error ? <Empty title={of.error} action={t.retry} onAction={() => void of.reload()} /> : <Empty busy />;
  return (
    <KeyboardScreen offset={headerHeight}>
      <ScrollView
        ref={scroll}
        style={{ backgroundColor: c.bg }}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 + insets.bottom }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => void of.reload()} colors={[c.ink]} />}
      >
        <Stale error={of.error} />
        <Said message={of.said} />
        {children(of.d)}
      </ScrollView>
    </KeyboardScreen>
  );
}
