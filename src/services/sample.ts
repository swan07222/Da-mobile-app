// A lead's sample for a brief: in resumable pieces like a shot's result, and in one request to a site from before that. It is
// a job (jobs.ts): it goes on when the brief is left, and its file stays until it was sent or another is picked.
import { ApiError, errorText, serverFailed, postForm } from './api';
import { draftAt, keepDraft } from './drafts';
import { appendFile } from './files';
import { t, w } from './i18n';
import { runJob } from './jobs';
import { resuming } from './tasks/jobs';
import { type Pick, sendInPieces } from './tasks/upload';

type Progress = Parameters<typeof sendInPieces>[3];
const VIDEO = /\.(mp4|mov|m4v|avi|mkv|webm)$/i;

/** A video or a ZIP. Phones often give a ZIP another type, so its name counts too; mime: what the phone says it is */
export const isSample = (name: string, mime = '') => /^video\//.test(mime) || VIDEO.test(name) || /\.zip$/i.test(name);

/** Throws Stopped or why not, as sendInPieces. An unfinished one goes on when the file is sent again */
export async function sendSample(brief: string, file: Pick, note: string, signal: AbortSignal, onProgress: Progress) {
  let begun = false;
  try {
    await sendInPieces(
      `${brief}/uploads`,
      file,
      signal,
      p => {
        begun = true;
        onProgress(p);
      },
      undefined,
      { note },
    );
  } catch (e) {
    if (begun || !(e instanceof ApiError) || e.status !== 404) throw e;
    const form = new FormData();
    form.append('note', note);
    appendFile(form, 'sample', {
      uri: file.uri,
      name: file.name,
      type: /\.zip$/i.test(file.name) ? 'application/zip' : 'video/mp4',
    });
    await postForm(`${brief}/sample`, form, 30 * 60e3);
  }
}

export const sampleJob = (brief: string) => `brief:${brief}:sample`;
/** Where the note is kept while it is typed (drafts.ts) */
export const sampleNote = (brief: string) => `sample:${brief}`;

/** Sends it with the note as it is now; the note is forgotten once the site has both */
export function uploadSample(brief: { id: string; title: string }, file: Pick, note: string) {
  const { id, title } = brief;
  return runJob(
    {
      id: sampleJob(id),
      upload: true,
      title,
      name: file.name,
      to: { name: 'Brief', params: { id, title } },
      picks: [file],
    },
    {
      awake: true,
      async step(s) {
        await sendSample(`/briefs/${encodeURIComponent(id)}`, file, note.trim(), s.signal, p => {
          if (p.resumedFrom) s.say({ kind: 'ok', text: resuming(p.resumedFrom, p.total) });
          if (p.retryIn) s.retry(p.retryIn);
          else s.progress(p.total ? p.received / p.total : 0);
        });
        if (draftAt(sampleNote(id)) === note) keepDraft(sampleNote(id), '');
        return { message: { kind: 'ok', text: w('page.brief.sampleUploaded') } };
      },
      failed: (e, stopped) => ({
        message: stopped
          ? { kind: 'warn', text: w('workbench.QuickUpload.cancelledResume') }
          : { kind: 'bad', text: errorText(e, t.network, serverFailed(e) ? t.serverError : t.error) },
      }),
    },
  );
}
