import { StyleSheet, Text, View } from 'react-native';
import { t, w } from '../../../services/i18n';
import type { Preset } from '../../../services/tasks/list';
import type { WorkPage } from '../../../services/tasks/workbench';
import { Chips, Input } from '../../components';
import { c, fs, type } from '../../theme';
import type { useWorkbench } from './useWorkbench';

/** The search box, the quick views and how many of the shots they leave */
export function WorkFilter({ list, data }: { list: ReturnType<typeof useWorkbench>; data: WorkPage }) {
  const { tab, rows } = list;
  const visible = list.sections.reduce((n, g) => n + g.n, 0);
  return (
    <View style={{ paddingHorizontal: 16, gap: 8 }}>
      <Input
        icon="search"
        placeholder={t.searchTasks}
        accessibilityLabel={
          list.serverSearch ? w('page.org-work.searchAllApproved') : w('page.org-work.searchNameTaskCodeOr')
        }
        value={list.query}
        onChangeText={list.setQuery}
        returnKeyType="search"
        onSubmitEditing={list.search}
      />
      <Chips<Preset>
        style={{ paddingHorizontal: 0, paddingVertical: 2 }}
        value={list.preset}
        onChange={list.setPreset}
        items={[
          { key: 'all', label: w('common.all') },
          ...(data.member ? [{ key: 'mine' as const, label: w('page.org-work.onlyMine') }] : []),
          ...(data.manyMembers && tab === 'todo'
            ? [{ key: 'none' as const, label: w('page.org-work.notTakenYet') }]
            : []),
          ...(tab === 'todo' || tab === 'fix' ? [{ key: 'due' as const, label: w('page.org-work.dueSoonest') }] : []),
        ]}
      />
      {list.filtered && rows.length > 0 && (
        <Text style={st.shown}>
          {w('page.org-work.showingOf', { n: visible, total: rows.length })}
          {visible < rows.length && (
            <Text style={st.link} onPress={list.reset}>
              {' '}
              {w('page.org-work.showAllShots')}
            </Text>
          )}
        </Text>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  shown: { fontSize: fs.xs, color: c.muted, ...type(400) },
  link: { color: c.ink, textDecorationLine: 'underline', ...type(600) },
});
