// A lead's sample for a brief: in resumable pieces like a shot's result, and in one request to a site from before that
import { ApiError, postForm } from './api';
import { appendFile } from './files';
import { type Pick, sendInPieces } from './tasks/upload';

export type SampleFile = Pick & { mime: string };
type Progress = Parameters<typeof sendInPieces>[3];

/** Whether it went in pieces; throws Stopped or why not, as sendInPieces. An unfinished one goes on when the file is sent again */
export async function sendSample(
  brief: string,
  file: SampleFile,
  note: string,
  signal: AbortSignal,
  onProgress: Progress,
) {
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
    appendFile(form, 'sample', { uri: file.uri, name: file.name, type: file.mime });
    await postForm(`${brief}/sample`, form, 30 * 60e3);
  }
}
