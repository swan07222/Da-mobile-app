// What was typed outside the chats and not sent yet (a brief's comment, the note of a sample), by where it belongs. Kept in the
// account's private documents until sent, emptied or an explicit sign-out. A chat's draft is in chat/outbox.ts.
import { localFile } from './files';

const file = (name = 'typed.json') => localFile(['drafts'], name, true);

function readAll(): Record<string, string> {
  try {
    const f = file();
    const all: unknown = f.exists ? JSON.parse(f.textSync()) : {};
    return Object.fromEntries(
      Object.entries(all && typeof all === 'object' ? all : {}).filter(
        (x): x is [string, string] => typeof x[1] === 'string',
      ),
    );
  } catch {
    return {};
  }
}

export const draftAt = (place: string) => readAll()[place] ?? '';

/** Nothing typed forgets it. Storage trouble must not stop the typing: it is then kept only while the screen is open */
export function keepDraft(place: string, text: string) {
  try {
    const all = readAll();
    if ((all[place] ?? '') === text) return;
    if (text.trim()) all[place] = text;
    else delete all[place];
    const partial = file('typed.json.part');
    partial.writeSync(JSON.stringify(all));
    partial.moveSync(file(), { overwrite: true });
  } catch {
    /* see above */
  }
}

export const draftCount = () => Object.keys(readAll()).length;
