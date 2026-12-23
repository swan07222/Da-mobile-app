// Project briefs for team leads, read from the website's own pages (pages/briefs.tsx and pages/brief.tsx) as data
import { page } from './api';

export type Att = { idx: number; name: string; size: number };
export type Status = 'selected' | 'sample' | 'feedback' | 'none';
export type BriefRow = {
  id: string;
  title: string;
  client: string;
  publishedAt: string;
  feedbackUntil: string;
  open: boolean;
  unread: boolean;
  feedback: number;
  samples: number;
  status: Status;
  docs: Att[];
  videos: Att[];
  results: Att[];
};
type Sample = {
  idx: number;
  status: string;
  at: string;
  fileName: string;
  size: number;
  video: boolean;
  note: string;
  reviewNote: string;
};
export type BriefPage = {
  brief: { id: string; title: string; client: string; publishedAt: string; feedbackUntil: string; note: string };
  docs: Att[];
  videos: Att[];
  results: Att[];
  feedback: { who: string; at: string; text: string }[];
  samples: Sample[];
  open: boolean;
  team: string;
  maxUploadMB: number;
  message: string;
  error: string;
};

/** May this account see briefs (team leads and co-admins; the site answers 403 to others) */
export async function canSeeBriefs(): Promise<boolean> {
  try {
    await page('/briefs');
    return true;
  } catch {
    return false;
  }
}
