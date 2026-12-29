import { Text, View } from 'react-native';
import { postForm } from '../../../services/api';
import type { BriefPage } from '../../../services/briefs';
import { fmtMinute } from '../../../services/format';
import { w } from '../../../services/i18n';
import { Button, Input, Section, words as shared } from '../../components';
import { useDraftText } from '../../hooks/useDraftText';
import type { Act } from '../../hooks/usePageData';

/** My comments on a brief, and the box to leave one while it is open */
export function BriefComments({ d, base, busy, act }: { d: BriefPage; base: string; busy: string; act: Act }) {
  const { text, change, sent } = useDraftText(`comment:${d.brief.id}`);
  const sendFeedback = () =>
    act('feedback', async () => {
      await postForm(`${base}/feedback`, { text: text.trim() });
      sent();
      return w('page.brief.commentSubmitted');
    });

  return (
    <Section title={w('page.brief.myComments')} sub={w('page.brief.onlyDispatchSeesAllLeaders')}>
      {d.feedback.length ? (
        d.feedback.map(f => (
          <View key={`${f.at}:${f.who}:${f.text}`} style={shared.item}>
            <Text style={shared.meta}>
              <Text style={shared.who}>{f.who}</Text> {fmtMinute(f.at)}
            </Text>
            <Text selectable style={shared.note}>
              {f.text}
            </Text>
          </View>
        ))
      ) : (
        <Text style={shared.empty}>{w('page.brief.youHaveNotCommentedYet')}</Text>
      )}
      {d.open && (
        <View style={{ gap: 8, marginTop: 6 }}>
          <Text style={shared.label}>{w('page.brief.leaveAComment')}</Text>
          <Input
            multiline
            maxLength={3000}
            value={text}
            onChangeText={change}
            placeholder={w('page.brief.yourViewOnScopeDifficulty')}
            style={{ minHeight: 96 }}
          />
          <Button
            title={w('page.brief.submitComment')}
            onPress={sendFeedback}
            busy={busy === 'feedback'}
            disabled={!text.trim()}
            style={{ alignSelf: 'flex-start' }}
          />
        </View>
      )}
    </Section>
  );
}
