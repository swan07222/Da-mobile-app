import { StyleSheet, View } from 'react-native';
import { c } from '../theme';
import { Icon } from './Icon';

/** The tick box of a list row (the row itself is what one presses) */
export function Checkbox({ on, size = 24 }: { on: boolean; size?: number }) {
  return (
    <View style={[st.box, { width: size, height: size }, on && st.on]}>
      {on && <Icon name="check" size={14} color={c.onInk} />}
    </View>
  );
}

const st = StyleSheet.create({
  box: { borderRadius: 4, borderWidth: 1, borderColor: c.lineStrong, alignItems: 'center', justifyContent: 'center' },
  on: { backgroundColor: c.ink, borderColor: c.ink },
});
