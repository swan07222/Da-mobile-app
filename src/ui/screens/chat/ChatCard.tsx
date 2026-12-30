// A card in a chat: a team invitation or join request with its buttons, or a post of the Projects page
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { chatError } from '../../../services/chat/errors';
import { type Card, type CardStep, cardPath, cardSteps, type TeamCard, teamStep } from '../../../services/features';
import { fill, t, w } from '../../../services/i18n';
import { stepped } from '../../../services/live';
import { go } from '../../../services/notify';
import { Button, confirm, tell, words } from '../../components';
import { c, r } from '../../theme';

const DONE: Record<CardStep, TeamCard['state']> = { accept: 'accepted', decline: 'declined', cancel: 'closed' };

export function ChatCard({ card }: { card: Card }) {
  return card.type === 'hall' ? <Posted card={card} /> : <Team card={card} />;
}

function Posted({ card }: { card: Extract<Card, { type: 'hall' }> }) {
  if (card.state === 'deleted') return <Text style={[words.meta, st.card]}>{t.hall.gone}</Text>;
  if (!card.state) return null;
  return (
    <View style={st.card}>
      <Text style={words.who}>{card.title}</Text>
      <Text style={words.meta}>
        {[
          card.kind && t.hall.kinds[card.kind],
          card.state === 'open' ? t.hall.open : t.hall.closed,
          `${t.hall.replyBy} ${card.replyBy}`,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      <Button
        small
        kind="ghost"
        title={t.hall.view}
        onPress={() => go({ name: 'Project', params: { id: card.id, title: card.title || '' } })}
      />
    </View>
  );
}

function Team({ card }: { card: TeamCard }) {
  // what was just pressed, until the message is read again
  const [done, setDone] = useState<{ card: TeamCard; state: TeamCard['state'] } | null>(null);
  const [busy, setBusy] = useState<CardStep | ''>('');
  const shown = done?.card === card ? { ...card, state: done.state } : card;
  const take = async (step: CardStep) => {
    if (busy) return;
    setBusy(step);
    try {
      const said = await teamStep(cardPath(card, step));
      setDone({ card, state: DONE[step] });
      // another team has other places and other people
      stepped();
      if (said) tell(said);
    } catch (e) {
      tell(chatError(e));
    } finally {
      setBusy('');
    }
  };
  // joining a team gives back the shots at hand: asked first
  const press = (step: CardStep) =>
    card.type === 'invite' && step === 'accept'
      ? confirm('', w('chat.team.acceptInviteQ', { team: card.team }), {
          text: t.teams.accept,
          onPress: () => void take(step),
        })
      : void take(step);
  return (
    <View style={st.card}>
      <Text style={words.who}>{fill(card.type === 'invite' ? t.inviteCard : t.requestCard, { team: card.team })}</Text>
      {!!card.note && <Text style={words.meta}>{card.note}</Text>}
      <Text style={words.meta}>{t.cardState[shown.state]}</Text>
      <View style={words.pills}>
        {cardSteps(shown).map(step => (
          <Button
            key={step}
            small
            kind={step === 'accept' ? 'primary' : 'ghost'}
            title={step === 'cancel' ? t.teams.withdraw : t.teams[step]}
            busy={busy === step}
            onPress={() => press(step)}
          />
        ))}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  card: {
    alignSelf: 'stretch',
    minWidth: 220,
    gap: 6,
    padding: 10,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: r,
    backgroundColor: c.surface,
  },
});
