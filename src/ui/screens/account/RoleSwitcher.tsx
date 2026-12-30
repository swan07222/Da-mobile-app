// Under the person's name, with two or more roles: the one the app shows (services/views.ts). Pressed, it lists them all with
// how much waits in each
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { w } from '../../../services/i18n';
import type { ViewState } from '../../app/useView';
import { Badge, FoldArrow, Icon } from '../../components';
import { c, fs, type } from '../../theme';
import { st as shared } from './parts';

export function RoleSwitcher({ choices, choose }: Pick<ViewState, 'choices' | 'choose'>) {
  const [open, setOpen] = useState(false);
  const now = choices.find(x => x.on);
  if (!now) return null;
  const waiting = choices.reduce((n, x) => n + x.waiting, 0);
  const title = w('ui.Shell.activeRole');
  const row = ({ pressed }: { pressed: boolean }) => [shared.row, pressed && { backgroundColor: c.hover }];
  return (
    <View style={shared.group}>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={[title, now.name, waiting || ''].filter(Boolean).join(', ')}
        style={x => [row(x), !open && { borderBottomWidth: 0 }]}
      >
        <View style={{ flex: 1 }}>
          <Text style={shared.hint}>{title}</Text>
          <Text style={st.now}>{now.name}</Text>
        </View>
        <Badge n={waiting} />
        <FoldArrow open={open} />
      </Pressable>
      {open && (
        <View accessibilityRole="radiogroup" accessibilityLabel={title}>
          {choices.map((x, i) => (
            <Pressable
              key={x.view}
              onPress={() => {
                setOpen(false);
                choose(x.view);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: x.on }}
              accessibilityLabel={x.waiting ? `${x.name}, ${x.waiting}` : x.name}
              style={y => [row(y), i === choices.length - 1 && { borderBottomWidth: 0 }]}
            >
              <Text style={[shared.label, { flex: 1 }, x.on && type(700)]}>{x.name}</Text>
              {x.on ? <Icon name="check" size={18} color={c.ink} /> : <Badge n={x.waiting} />}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const st = StyleSheet.create({ now: { fontSize: fs.md, color: c.text, ...type(700) } });
