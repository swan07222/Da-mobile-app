import { useIsFocused } from '@react-navigation/native';
import { useState } from 'react';
import { View } from 'react-native';
import { useBadgeSync } from '../../../services/badges';
import { w } from '../../../services/i18n';
import { Tabs } from '../../components';
import { Board } from './Board';
import { Feed } from './Feed';

/** The bell's list, and (for everyone but clients) the group announcements beside it */
export function Notices({
  openPath,
  announcements,
  onUnread,
}: {
  openPath: (path: string) => void;
  announcements: boolean;
  onUnread: (n: number) => void;
}) {
  const [sec, setSec] = useState<'feed' | 'board'>('feed');
  const focused = useIsFocused();
  useBadgeSync('notice', focused && announcements && sec === 'board', onUnread);
  return (
    <View style={{ flex: 1 }}>
      {announcements && (
        <Tabs
          items={[
            { key: 'feed' as const, label: w('ui.Bell.title') },
            { key: 'board' as const, label: w('ui.Bell.announcements') },
          ]}
          value={sec}
          onChange={setSec}
        />
      )}
      {sec === 'feed' || !announcements ? <Feed openPath={openPath} onUnread={onUnread} /> : <Board />}
    </View>
  );
}
