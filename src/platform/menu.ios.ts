import { ActionSheetIOS } from 'react-native';
import type { MenuRequest } from './menuTypes';

export function showNativeMenu({ title, message, items, cancel }: MenuRequest) {
  const destructive = items.map((x, i) => (x.destructive ? i : -1)).filter(i => i >= 0);
  ActionSheetIOS.showActionSheetWithOptions(
    {
      title,
      message: message || undefined,
      options: [...items.map(x => x.text), cancel],
      cancelButtonIndex: items.length,
      destructiveButtonIndex: destructive,
    },
    i => {
      if (i < items.length) items[i].onPress();
    },
  );
  return true;
}
