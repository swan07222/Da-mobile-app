// The shots a workbench tab lists after the search box and the quick views, grouped by day as the site does
import { w } from '../i18n';
import { memberOf } from './words';
import type { RowData } from './workbench';

export type Preset = 'all' | 'mine' | 'none' | 'due';
type DayGroup = { key: string; title: string; n: number; dur: number; data: RowData[] };

// A row's searchable words, put together once: every key typed in the search box looks at every row.
const words = new WeakMap<RowData, string>();
function searchable(r: RowData) {
  let text = words.get(r);
  if (text === undefined) {
    text = [r.file, r.code, r.client, r.production, r.project, r.folder, r.pkg, memberOf(r), r.test ? 'test 测试' : '']
      .join(' ')
      .toLowerCase();
    words.set(r, text);
  }
  return text;
}

export function groupRows(rows: RowData[], text: string, preset: Preset): DayGroup[] {
  const terms = text.split(/\s+/).filter(Boolean);
  const list = rows.filter(r => {
    if ((preset === 'mine' && r.claim !== 'mine') || (preset === 'none' && r.claim !== 'none')) return false;
    return terms.every(term => searchable(r).includes(term));
  });

  if (preset === 'due') {
    list.sort((a, b) => (a.dueMs || Infinity) - (b.dueMs || Infinity) || b.timeMs - a.timeMs);
    return list.length ? [{ key: 'due', title: '', n: list.length, dur: 0, data: list }] : [];
  }
  // grouped by day (the site's default), groups in the order of their first row
  const map = new Map<string, DayGroup>();
  for (const r of list) {
    const k = r.day || '-';
    let g = map.get(k);
    if (!g) {
      g = { key: k, title: r.dayLabel || w('page.org-work.undated'), n: 0, dur: 0, data: [] };
      map.set(k, g);
    }
    g.data.push(r);
    g.n += 1;
    g.dur += r.durationSec || 0;
  }
  return [...map.values()];
}
