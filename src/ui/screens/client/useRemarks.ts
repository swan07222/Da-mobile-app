import { useMemo } from 'react';
import type { Remark } from '../../../services/client';
import { useDraftText } from '../../hooks/useDraftText';

function read(text: string): Remark[] {
  try {
    const list = JSON.parse(text);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** What the client noted about a version and did not send yet: a list, and the remark being written. Both are kept on the phone */
export function useRemarks(project: string, version: string) {
  const kept = useDraftText(`remarks:${project}:${version}`);
  const note = useDraftText(`remark:${project}:${version}`);
  const list = useMemo(() => read(kept.text), [kept.text]);
  return {
    list,
    put: (next: Remark[]) => kept.change(next.length ? JSON.stringify(next) : ''),
    note,
    unsent: list.length + (note.text.trim() ? 1 : 0),
    clear() {
      kept.sent();
      note.sent();
    },
  };
}
export type Remarks = ReturnType<typeof useRemarks>;
