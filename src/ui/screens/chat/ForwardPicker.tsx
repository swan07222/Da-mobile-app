import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText } from '../../../services/api';
import { type Conv, type ForwardTo, forwardTargets, type Person, personKey } from '../../../services/chat/directory';
import { t, w } from '../../../services/i18n';
import { Avatar, Button, Checkbox, Input, tell } from '../../components';
import { useMotion } from '../../components/Motion';
import { c, fs, r, type } from '../../theme';
import { direct, isListed, loadConvs, loadPeople, toggled } from './conversationData';

/** Forward a message: pick up to 10 chats (not project channels), or people one has no chat with yet, which begins one */
export function ForwardPicker({
  from,
  me,
  visible,
  onClose,
  onSend,
}: {
  from: string;
  me: string;
  visible: boolean;
  onClose: () => void;
  onSend: (ids: string[]) => Promise<void>;
}) {
  const motion = useMotion();
  const [list, setList] = useState<Conv[] | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [failed, setFailed] = useState('');
  const [q, setQ] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!visible) return;
    setPicked([]);
    setQ('');
  }, [visible]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another attempt is a reason to ask again
  useEffect(() => {
    if (!visible) return;
    setFailed('');
    // Closed or opened again meanwhile: an answer from before must not replace a newer list.
    let current = true;
    loadConvs().then(
      d => current && setList(d.conversations.filter(isListed)),
      e => current && setFailed(errorText(e, t.network, t.serverError)),
    );
    // Without them the chats can still be chosen
    loadPeople().then(
      d => current && setPeople(d.people),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [visible, attempt]);
  const words = q.trim().toLowerCase();
  const { chats, others } = forwardTargets(list || [], list ? people : [], { from, me, words });
  const sections = [
    { key: 'chats', title: others.length ? t.chats : '', data: chats },
    { key: 'people', title: t.people, data: others },
  ].filter(x => x.data.length);
  const tick = (id: string) => setPicked(x => (x.length >= 10 && !x.includes(id) ? x : toggled(x, id)));
  async function go() {
    setBusy(true);
    try {
      const ids: string[] = [];
      try {
        for (const id of picked) {
          const person = people.find(p => personKey(p.id) === id);
          ids.push(person ? await direct(person.id) : id);
        }
      } catch (e) {
        tell(errorText(e, t.network, t.serverError));
        return;
      }
      await onSend(ids);
      onClose();
    } catch {
      // Said by the caller; the picker stays open to try again.
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      visible={visible}
      transparent
      animationType={motion ? 'slide' : 'none'}
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <KeyboardAvoidingView behavior="padding" style={st.back}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t.cancel}
        />
        <View style={[st.sheet, { paddingBottom: 10 + insets.bottom }]} accessibilityViewIsModal>
          <Text accessibilityRole="header" style={st.sheetTitle}>
            {w('chat.Messages.forwardTo')}
          </Text>
          <Text style={st.sheetHint}>{w('chat.Messages.forwardPick')}</Text>
          <View style={{ paddingHorizontal: 16, paddingBottom: 6 }}>
            <Input icon="search" placeholder={t.chatsOrPeople} value={q} onChangeText={setQ} />
          </View>
          <SectionList<ForwardTo, (typeof sections)[number]>
            sections={sections}
            stickySectionHeadersEnabled={false}
            renderSectionHeader={({ section }) => (section.title ? <Text style={st.head}>{section.title}</Text> : null)}
            keyboardShouldPersistTaps="handled"
            keyExtractor={x => x.id}
            style={{ maxHeight: 380 }}
            ListEmptyComponent={
              failed && !list ? (
                <View style={{ padding: 16, gap: 8, alignItems: 'flex-start' }}>
                  <Text style={st.sheetHintText}>{failed}</Text>
                  <Button kind="ghost" small title={t.retry} onPress={() => setAttempt(n => n + 1)} />
                </View>
              ) : (
                <Text style={[st.sheetHint, { padding: 16 }]}>
                  {!list ? '…' : words ? w('chat.dialogs.noOneMatchesThatName') : w('chat.Messages.noChats')}
                </Text>
              )
            }
            renderItem={({ item }) => {
              const on = picked.includes(item.id);
              return (
                <Pressable
                  onPress={() => tick(item.id)}
                  style={({ pressed }) => [st.pick, pressed && { backgroundColor: c.hover }]}
                  accessibilityRole="checkbox"
                  accessibilityLabel={item.title}
                  accessibilityState={{ checked: on, disabled: !on && picked.length >= 10 }}
                >
                  <Checkbox on={on} size={22} />
                  <Avatar id={item.id} name={item.title} initials={item.initials} photo={item.photo} size={32} />
                  <Text style={st.pickName} numberOfLines={1}>
                    {item.title}
                  </Text>
                </Pressable>
              );
            }}
          />
          <View style={st.sheetFoot}>
            <Pressable onPress={onClose} style={st.footBtn} accessibilityRole="button">
              <Text style={st.footCancel}>{t.cancel}</Text>
            </Pressable>
            <Pressable
              onPress={go}
              disabled={!picked.length || busy}
              accessibilityRole="button"
              accessibilityState={{ disabled: !picked.length || busy, busy }}
              style={[st.footBtn, st.footGo, (!picked.length || busy) && { opacity: 0.45 }]}
            >
              <Text style={st.footGoText}>
                {w('chat.Messages.forward')}
                {picked.length ? ` (${picked.length})` : ''}
              </Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const st = StyleSheet.create({
  back: { flex: 1, backgroundColor: 'rgba(10,10,10,0.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: c.surface, borderTopLeftRadius: 10, borderTopRightRadius: 10, paddingTop: 14 },
  sheetTitle: { paddingHorizontal: 16, fontSize: fs.md, color: c.text, ...type(700) },
  sheetHint: { paddingHorizontal: 16, marginTop: 2, marginBottom: 6, fontSize: fs.xs, color: c.muted, ...type(400) },
  sheetHintText: { fontSize: fs.sm, color: c.muted, ...type(400) },
  head: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4, fontSize: fs.xs, color: c.muted, ...type(650) },
  pick: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  pickName: { flex: 1, fontSize: fs.base, color: c.text, ...type(400) },
  sheetFoot: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: c.line,
  },
  footBtn: { height: 44, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', borderRadius: r },
  footCancel: { fontSize: fs.sm, color: c.muted, ...type(600) },
  footGo: { backgroundColor: c.act },
  footGoText: { fontSize: fs.sm, color: c.actInk, ...type(600) },
});
