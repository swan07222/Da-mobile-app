import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';

/** Is the keyboard open (the composer then sits on it, without the room kept for the phone's home bar) */
export function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const subs = [
      Keyboard.addListener('keyboardDidShow', () => setOpen(true)),
      Keyboard.addListener('keyboardDidHide', () => setOpen(false)),
    ];
    return () =>
      subs.forEach(x => {
        x.remove();
      });
  }, []);
  return open;
}
