import { useEffect, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Conv } from '../../../services/chat/directory';
import { t, w } from '../../../services/i18n';
import { Avatar, Checkbox } from '../../components';
import { useMotion } from '../../components/Motion';
import { c, fs, r, type } from '../../theme';
import { isListed, loadConvs, toggled } from './conversationData';

/** Forward a message: pick up to 10 chats (not project channels) */
export function ForwardPicker({
  from,
  visible,
  onClose,
  onSend,
}: {
  from: string;
  visible: boolean;
  onClose: () => void;
  onSend: (ids: string[]) => Promise<void>;
}) {
  const motion = useMotion();
  const [list, setList] = useState<Conv[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!visible) return;
    setPicked([]);
    // Closed or opened again meanwhile: an answer from before must not replace a newer list.
    let current = true;
    loadConvs().then(
      d => current && setList(d.conversations.filter(x => isListed(x) && x.id !== from)),
      () => current && setList([]),
    );
    return () => {
      current = false;
    };
  }, [visible, from]);
  const tick = (id: string) => setPicked(x => (x.length >= 10 && !x.includes(id) ? x : toggled(x, id)));
  async function go() {
    setBusy(true);
    try {
      await onSend(picked);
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
      <Pressable style={st.back} onPress={onClose}>
        <Pressable style={[st.sheet, { paddingBottom: 10 + insets.bottom }]} onPress={() => {}}>
          <Text style={st.sheetTitle}>{w('chat.Messages.forwardTo')}</Text>
          <Text style={st.sheetHint}>{w('chat.Messages.forwardPick')}</Text>
          <FlatList
            data={list || []}
            keyExtractor={x => x.id}
            style={{ maxHeight: 380 }}
            ListEmptyComponent={
              <Text style={[st.sheetHint, { padding: 16 }]}>{list ? w('chat.Messages.noChats') : '…'}</Text>
            }
            renderItem={({ item }) => {
              const on = picked.includes(item.id);
              return (
                <Pressable
                  onPress={() => tick(item.id)}
                  style={({ pressed }) => [st.pick, pressed && { backgroundColor: c.hover }]}
                  accessibilityState={{ checked: on }}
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
            <Pressable onPress={onClose} style={st.footBtn}>
              <Text style={st.footCancel}>{t.cancel}</Text>
            </Pressable>
            <Pressable
              onPress={go}
              disabled={!picked.length || busy}
              style={[st.footBtn, st.footGo, (!picked.length || busy) && { opacity: 0.45 }]}
            >
              <Text style={st.footGoText}>
                {w('chat.Messages.forward')}
                {picked.length ? ` (${picked.length})` : ''}
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const st = StyleSheet.create({
  back: { flex: 1, backgroundColor: 'rgba(10,10,10,0.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: c.surface, borderTopLeftRadius: 10, borderTopRightRadius: 10, paddingTop: 14 },
  sheetTitle: { paddingHorizontal: 16, fontSize: fs.md, color: c.text, ...type(700) },
  sheetHint: { paddingHorizontal: 16, marginTop: 2, marginBottom: 6, fontSize: fs.xs, color: c.muted, ...type(400) },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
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
  footBtn: { height: 40, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', borderRadius: r },
  footCancel: { fontSize: fs.sm, color: c.muted, ...type(600) },
  footGo: { backgroundColor: c.act },
  footGoText: { fontSize: fs.sm, color: c.actInk, ...type(600) },
});
