// The Projects page: posts, answers and attachments
import { api } from '../api';
import { appendFile } from '../files';
import { teamStep } from './teams';

export const KINDS = ['3d', 'miniprogram', 'other'] as const;
export type Kind = (typeof KINDS)[number];
export const ANSWERS = ['can', 'question', 'no'] as const;
export type Answer = (typeof ANSWERS)[number];
export const MAX_FILES = 10;
export type Post = {
  id: string;
  title: string;
  kind: Kind;
  status: 'open' | 'closed';
  replyBy: string;
  expired: boolean;
  budget: string;
  excerpt: string;
  /** Whether requirements and attachments are theirs to see */
  full: boolean;
  files?: number;
  mine: boolean;
  myAnswer: Answer | '';
  answers?: Record<Answer, number>;
  poster?: string;
  client?: string;
};
type HallFile = { id: string; name: string; size: number; url: string };
export type PostDetail = Omit<Post, 'files' | 'myAnswer' | 'answers'> & {
  requirements?: string;
  files?: HallFile[];
  canEdit: boolean;
  canClose: boolean;
  canDelete: boolean;
  canAnswer: boolean;
  myAnswer: { answer: Answer; note: string } | null;
  answers?: { name: string; answer: Answer; note: string; at: string; chatWith: string }[];
};
export const loadPosts = () => api<{ canPost: boolean; posts: Post[] }>('/api/v1/hall');
const hallPath = (id: string) => `/api/v1/hall/${encodeURIComponent(id)}`;
export const loadPost = async (id: string) => (await api<{ post: PostDetail }>(hallPath(id))).post;
export const hallStep = (id: string, step: 'close' | 'delete' | 'answer', data?: unknown) =>
  teamStep(`${hallPath(id)}/${step}`, data);

export type PostFields = { title: string; kind: Kind; requirements: string; replyBy: string; budget: string };
export type PickedFile = { uri: string; name: string; type: string; size: number };
/** A date as the site takes it, days from now */
export function dayFrom(days: number, now = new Date()) {
  const d = new Date(now.getTime() + days * 86400e3);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}
/** What is wrong with the form, as the site's own codes; '' when it may be sent. was: the deadline of an old post */
export function postProblem(f: PostFields, files: number, was = '', today = dayFrom(0)) {
  if (!f.title.trim()) return 'title';
  if (!f.requirements.trim()) return 'requirements';
  const day = f.replyBy.trim();
  // (a day that does not exist, such as 30 February, comes back as another)
  const at = /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T00:00:00Z`) : null;
  const real = !!at && !Number.isNaN(at.getTime()) && at.toISOString().startsWith(day);
  if (!real || (day < today && day !== was)) return 'replyby';
  return files > MAX_FILES ? 'filecount' : '';
}
/** A new post (id '') or an edit of one; remove: ids of attachments taken off */
export async function savePost(id: string, fields: PostFields, add: PickedFile[], remove: string[] = []) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value.trim());
  for (const file of add) appendFile(form, 'files', file);
  for (const file of remove) form.append('remove', file);
  return api<{ id?: string; message: string; post: PostDetail }>(id ? hallPath(id) : '/api/v1/hall', {
    method: 'POST',
    body: form,
    timeoutMs: 600_000,
  });
}
