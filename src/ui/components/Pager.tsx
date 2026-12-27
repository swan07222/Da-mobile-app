import { Text, View } from 'react-native';
import { t } from '../../services/i18n';
import { Button } from './Button';
import { words } from './Section';

/** The pages of a long list */
export function Pager({
  of: { page, pages },
  go,
}: {
  of: { page: number; pages: number };
  go: (page: number) => void;
}) {
  if (pages < 2) return null;
  return (
    <View style={[words.pills, { justifyContent: 'center', gap: 12 }]}>
      <Button small kind="ghost" title={t.previous} disabled={page <= 1} onPress={() => go(page - 1)} />
      <Text style={words.meta}>
        {page} / {pages}
      </Text>
      <Button small kind="ghost" title={t.next} disabled={page >= pages} onPress={() => go(page + 1)} />
    </View>
  );
}
