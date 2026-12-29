// The Projects page: every post, newest open ones first
import { Pressable, Text, View } from 'react-native';
import { loadPosts, type Post } from '../../../services/features';
import { t } from '../../../services/i18n';
import { go } from '../../../services/notify';
import { Button, Empty, PageScreen, Pill, words } from '../../components';
import { useRemote } from '../../hooks/useRemote';
import { c } from '../../theme';

export const stateOf = (p: Pick<Post, 'status' | 'expired'>) =>
  p.status === 'closed'
    ? { text: t.hall.closed, tone: 'closed' as const }
    : p.expired
      ? { text: t.hall.expired, tone: 'warn' as const }
      : { text: t.hall.open, tone: 'ok' as const };

export default function Projects() {
  const of = useRemote(loadPosts);
  return (
    <PageScreen of={of}>
      {d => (
        <>
          {d.canPost && <Button title={t.hall.post} onPress={() => go({ name: 'ProjectEdit', params: { id: '' } })} />}
          {!d.posts.length && <Empty title={t.hall.none} />}
          {d.posts.map(p => (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              onPress={() => go({ name: 'Project', params: { id: p.id, title: p.title } })}
              style={({ pressed }) => [words.card, pressed && { backgroundColor: c.hover }]}
            >
              <Text style={words.who}>{p.title}</Text>
              <View style={words.pills}>
                <Pill {...stateOf(p)} />
                <Pill text={t.hall.kinds[p.kind]} />
                {!!p.myAnswer && <Pill text={t.hall[p.myAnswer]} tone="mine" />}
              </View>
              <Text style={words.meta} numberOfLines={3}>
                {p.excerpt}
              </Text>
              <Text style={words.meta}>
                {[
                  `${t.hall.replyBy} ${p.replyBy}`,
                  p.budget,
                  p.answers ? `${t.hall.answers} ${p.answers.can + p.answers.question + p.answers.no}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </Pressable>
          ))}
        </>
      )}
    </PageScreen>
  );
}
