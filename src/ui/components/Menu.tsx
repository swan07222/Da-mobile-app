// A menu of actions. Android's dialogs show at most three buttons (a fourth is dropped without a word), so menus are an
// action sheet: the system one on iPhone, a sheet of our own on Android (MenuHost, mounted once in App).
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { showNativeMenu } from '../../services/platform/menu';
import type { MenuItem, MenuRequest } from '../../services/platform/menuTypes';
import { c, fs, type } from '../theme';
import { useMotion } from './Motion';

export type { MenuItem };

let showMenu: ((m: MenuRequest | null) => void) | null = null;

/** Offers items to choose from; Cancel (or a tap outside, or Back) closes it without doing anything */
export function menu(title: string, message: string | undefined, items: MenuItem[], cancel: string) {
  if (!items.length) return;
  const request = { title, message, items, cancel };
  if (!showNativeMenu(request)) showMenu?.(request);
}

/** What comes up from the foot of the screen: a title, what there is to see or choose, and the button that closes it */
export function Sheet({
  open,
  title,
  message,
  cancel,
  onClose,
  children,
}: {
  open: boolean;
  title?: string;
  message?: string;
  cancel?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const motion = useMotion();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={open}
      transparent
      animationType={motion ? 'fade' : 'none'}
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View style={s.sheetBack}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
        <View style={[s.sheet, { paddingBottom: 8 + insets.bottom, maxHeight: '85%' }]}>
          <View style={s.handle} />
          <ScrollView style={{ flexGrow: 0 }} bounces={false} keyboardShouldPersistTaps="handled">
            {!!title && (
              <Text style={s.sheetTitle} numberOfLines={2}>
                {title}
              </Text>
            )}
            {!!message && (
              <Text style={s.sheetMsg} numberOfLines={3}>
                {message}
              </Text>
            )}
            {children}
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [s.sheetItem, s.sheetCancel, pressed && { backgroundColor: c.hover }]}
          >
            <Text style={[s.sheetText, { color: c.muted }]}>{cancel}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/** Android's menu sheet (see menu) */
export function MenuHost() {
  const [m, setM] = useState<MenuRequest | null>(null);
  useEffect(() => {
    showMenu = setM;
    return () => {
      showMenu = null;
    };
  }, []);
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(pending.current), []);
  const close = () => setM(null);
  return (
    <Sheet open={!!m} title={m?.title} message={m?.message} cancel={m?.cancel} onClose={close}>
      {m?.items.map(x => (
        <Pressable
          key={x.text}
          accessibilityRole="button"
          onPress={() => {
            close();
            pending.current = setTimeout(x.onPress, 50);
          }}
          style={({ pressed }) => [s.sheetItem, pressed && { backgroundColor: c.hover }]}
        >
          <Text style={[s.sheetText, x.destructive && { color: c.bad }]}>{x.text}</Text>
        </Pressable>
      ))}
    </Sheet>
  );
}

const s = StyleSheet.create({
  sheetBack: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(10,10,10,0.45)' },
  handle: { alignSelf: 'center', width: 36, height: 4, backgroundColor: c.line, borderRadius: 2, marginVertical: 6 },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: c.surface,
    borderTopWidth: 1,
    borderTopColor: c.line,
    paddingTop: 8,
  },
  sheetTitle: { fontSize: fs.base, color: c.text, paddingHorizontal: 20, paddingTop: 8, ...type(700) },
  sheetMsg: { fontSize: fs.sm, color: c.muted, paddingHorizontal: 20, paddingTop: 4, lineHeight: 20, ...type(400) },
  sheetItem: {
    minHeight: 52,
    justifyContent: 'center',
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: c.subtle,
  },
  sheetCancel: { borderBottomWidth: 0, marginTop: 4, borderTopWidth: 1, borderTopColor: c.line },
  sheetText: { fontSize: fs.md, color: c.text, ...type(500) },
});
