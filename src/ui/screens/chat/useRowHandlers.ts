import { useLayoutEffect, useMemo, useRef } from 'react';
import type { RowHandlers } from './ChatRow';

/** Rows get one handler object for the screen's life; its calls reach this render's functions. */
export function useRowHandlers(now: RowHandlers) {
  const latest = useRef(now);
  useLayoutEffect(() => {
    latest.current = now;
  });
  return useMemo<RowHandlers>(
    () => ({
      actions: m => latest.current.actions(m),
      unsent: p => latest.current.unsent(p),
      openFile: m => latest.current.openFile(m),
      react: (m, emoji) => latest.current.react(m, emoji),
      jump: seq => latest.current.jump(seq),
    }),
    [],
  );
}
