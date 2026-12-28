import { useIsFocused } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';
import { useBadgeSync } from '../../../services/badges';
import { w } from '../../../services/i18n';
import { Tabs } from '../../components';
import { Board } from './Board';
import { Feed } from './Feed';

/** The bell's list, and the announcements beside it. waiting: how many this person has still to confirm; null: none for them */
export function Notices({
  openPath,
  client,
  waiting,
  onUnread,
}: {
  openPath: (path: string) => void;
  client: boolean;
  waiting: number | null;
  onUnread: (n: number) => void;
}) {
  const announcements = waiting !== null;
  const [sec, setSec] = useState<'feed' | 'board'>(waiting ? 'board' : 'feed');
  const focused = useIsFocused();
  useBadgeSync('notice', focused && announcements && sec === 'board', onUnread);
  return (
    <View style={{ flex: 1 }}>
      {announcements && (
        <Tabs
          items={[
            { key: 'feed' as const, label: w('ui.Bell.title') },
            {
              key: 'board' as const,
              label: w('ui.Bell.announcements'),
              ...(waiting ? { n: waiting, alert: true } : {}),
            },
          ]}
          value={sec}
          onChange={setSec}
        />
      )}
      {sec === 'feed' || !announcements ? <Feed openPath={openPath} client={client} onUnread={onUnread} /> : <Board />}
    </View>
  );
}
