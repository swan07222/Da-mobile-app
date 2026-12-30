// What a client sees of their projects and answers there (the site's /client, /client/projects/ID and /client/work; website
// backend/src/modules/delivery/routes/client.js and modules/work/routes/client.js, app/pages/client.js and client-work.js).
import { ApiError, postForm, readJson, reason, request } from './api';
import { encodeForm, FORM_TYPE } from './form';
import { dayOf, fmtMinuteBj } from './format';
import { w } from './i18n';
import type { ItemFile } from './tasks/general';

type Stage = 'production' | 'ready' | 'updating' | 'awaiting' | 'changes' | 'signed';
/** A sign-off of a partial package: how many shots it held, of how many */
type Part = { shots: number; of: number } | null;
type Counts = { total: number; approved: number; review: number; abandoned?: number; notStarted?: number };

/** A task package on the list; ready: a delivery that has no answer yet */
export type Package = Counts & {
  id: string;
  title: string;
  productionId?: string;
  productionTitle?: string;
  pct: number;
  stage: Stage;
  signedPartial?: Part;
  deadline: string;
  ready: boolean;
  /** When it counts as signed off with no answer: '' when it does not; an older site does not say it */
  autoSignoffAt?: string;
};
/** A general project; waiting: delivered and not answered; acceptAt: when the first of those counts as accepted with no answer */
type General = {
  id: string;
  title: string;
  dueOn: string;
  total: number;
  done: number;
  waiting: number;
  acceptAt?: string;
};
export type ClientPage = { list?: Package[]; general?: General[] };
/** How much on the list waits for the client's answer: packages to sign off and delivered tasks */
export const clientWaiting = ({ list = [], general = [] }: ClientPage) =>
  list.filter(p => p.ready).length + general.reduce((n, g) => n + (g.waiting || 0), 0);

export type Shot = {
  id: string;
  code: string;
  file: string;
  state: 'not-started' | 'progress' | 'review' | 'approved' | 'abandoned';
  thumb: boolean;
  /** In the package: a remark may name it; preview: it can be watched */
  released: boolean;
  preview: boolean;
  duration: number | null;
};
type Delivery = {
  version: string;
  versionNo?: number;
  size: number;
  at: string;
  partial: boolean;
  shots?: number;
  of?: number;
  changes: { added: string[]; revised: string[]; removed: string[] } | null;
  unfinished: number | null;
  abandoned: string[] | null;
  removedAt?: string;
  /** The changes asked for are being made: more remarks may be sent, signing it off waits for the new version */
  updating?: boolean;
  keepUntil?: string;
};
type Decision = {
  status: string;
  at: string;
  version: string;
  versionNo?: number;
  auto: boolean;
  by: string;
  note: string;
  partial?: Part;
  reply?: { note: string; at: string } | null;
};
export type Project = Counts & {
  id: string;
  title: string;
  productionTitle?: string;
  deadline: string;
  pct: number;
  stage: Stage;
  signedPartial?: Part;
  stale: boolean;
  /** 'approved', 'changes' or none, and which one it is: a sign-off says what it had seen */
  decision: string;
  decisionKey: string;
  filesGone: '' | 'auto' | 'you' | 'signed' | 'team';
  canAct: boolean;
  archived?: boolean;
  autoSignoffAt: string;
  filesDeleteAt?: string;
  delivery: Delivery | null;
  history: Decision[];
  shots: Shot[];
};
/** One thing to change: in the whole delivery, or in one of its shots, at a moment of it (s) */
export type Remark = { shotId: string; seconds: string; note: string };
type Feedback = Remark & { field: 'shot' | 'time' | 'note' };
export type ProjectPage = { project: Project; ok: string; feedback: Feedback | null };

export const projectPath = (id: string) => `/client/projects/${encodeURIComponent(id)}`;
export const maxRemarks = 100;

/** "Signed off", or how much of it was, when the package was partial */
export const signedText = (partial?: Part) =>
  partial ? w('ui.delivery.signedOffPartial', { n: partial.shots, of: partial.of }) : w('ui.delivery.signedOff');
export const stageText = (stage: Stage, partial?: Part) =>
  stage === 'signed'
    ? signedText(partial)
    : w(
        {
          production: 'ui.delivery.inProduction',
          ready: 'ui.delivery.readyToPackage',
          updating: 'ui.delivery.deliveryBeingUpdated',
          awaiting: 'ui.delivery.awaitingSignOff',
          changes: 'ui.delivery.changesRequested',
        }[stage],
      );
/** Until when a package on the list waits for an answer (Beijing time); '' when nothing happens by itself */
export const packageAnswerBy = (p: Pick<Package, 'ready' | 'autoSignoffAt'>) =>
  p.ready && p.autoSignoffAt ? w('common.acceptedWithNoAnswer', { date: fmtMinuteBj(p.autoSignoffAt) }) : '';
/** The same for the first waiting task of a general project */
export const generalAnswerBy = (g: Pick<General, 'waiting' | 'acceptAt'>) =>
  g.waiting > 0 && g.acceptAt ? w('common.firstAcceptedWithNoAnswer', { date: fmtMinuteBj(g.acceptAt) }) : '';
/** "4 of 6 approved · 1 in review" (website areas/delivery/status.ts) */
export const countsText = (n: Counts) =>
  [
    w('delivery.status.approvedOf', { approved: n.approved, total: n.total }),
    n.review && w('delivery.status.inReview', { n: n.review }),
    n.notStarted && w('delivery.status.notStarted', { n: n.notStarted }),
    n.abandoned && w('delivery.status.abandoned', { n: n.abandoned }),
  ]
    .filter(Boolean)
    .join(' · ');
/** A version for people: its day and number; its hash only when it has none */
export const versionText = (d: { at: string; versionNo?: number; version: string }) =>
  d.versionNo ? w('delivery.status.version', { date: dayOf(d.at), no: d.versionNo }) : d.version.slice(0, 8);

/** Why there is nothing to download right now */
function noDelivery(p: Project) {
  if (p.filesGone)
    return w(
      {
        auto: 'delivery.ClientProject.filesDeletedAuto',
        you: 'delivery.ClientProject.youSignedOffThisDelivery',
        signed: 'delivery.ClientProject.filesDeletedSignedOff',
        team: 'delivery.ClientProject.filesDeletedByTeam',
      }[p.filesGone],
    );
  if (p.stale) return w('delivery.ClientProject.theTeamIsUpdatingThe');
  return w(
    p.stage === 'ready'
      ? 'delivery.ClientProject.allShotsApprovedPackaging'
      : 'delivery.ClientProject.theDownloadAppearsHereAfter',
  );
}
/** The version on the table may be signed off or sent back by this person */
export const mayDecide = (p: Project) => p.canAct && !!p.delivery && p.decision !== 'approved';

/** The site's rule for a time in a shot, asked before a remark joins the list: there it would be refused much later */
export const timeFits = (seconds: string, shot?: Shot) =>
  !seconds || (!!shot && /^\d{1,6}(\.\d{1,3})?$/.test(seconds) && !(shot.duration && Number(seconds) > shot.duration));

/** The moment a player stands at, for a remark. Never past the shot's end: the video itself may run a little longer */
export const momentOf = (seconds: number, duration?: number | null) =>
  Math.floor(Math.min(seconds, duration || seconds) * 100) / 100;

const DONE: Record<string, string> = {
  approved: 'delivery.ClientProject.deliverySignedOffThankYou',
  changes: 'delivery.ClientProject.yourChangeRequestWasSent',
};
const REFUSED: Record<string, string> = {
  'no-delivery': 'delivery.ClientProject.theDeliveryPackageIsNot',
  'delivery-changed': 'delivery.ClientProject.theDeliveryPackageHasChanged',
  'changes-asked': 'delivery.ClientProject.changesWereAskedMeanwhile',
  'already-approved': 'delivery.ClientProject.thisDeliveryVersionHasAlready',
  'own-work': 'delivery.ClientProject.ownWork',
  archived: 'delivery.ClientProject.projectArchived',
};
const WRONG: Record<Feedback['field'], string> = {
  shot: 'delivery.ClientProject.chooseAShotFromThis2',
  time: 'delivery.ClientProject.enterATimeWithinThe2',
  note: 'delivery.ClientProject.describeWhatNeedsToChange',
};
/**
 * Signs the delivery off, or asks for changes. The site answers with its page, which says what became of it: another version
 * came, someone else asked for changes meanwhile, or a remark it does not take.
 */
async function decide(p: Project, fields: Record<string, string>) {
  const r = await request(`${projectPath(p.id)}/decision`, {
    method: 'POST',
    headers: { ...FORM_TYPE, 'X-M3D-Page': '1' },
    body: encodeForm({ ...fields, deliveryVersion: p.delivery?.version || '' }),
  });
  const shown: { props?: Partial<ProjectPage> } | undefined = r.ok || r.status === 422 ? await readJson(r) : undefined;
  const props = shown?.props;
  if (!props) throw new ApiError(r.status, `http-${r.status}`, await reason(r));
  if (props.feedback) {
    const { field, shotId, note } = props.feedback;
    const code = p.shots.find(s => s.id === shotId)?.code;
    throw new ApiError(422, 'refused', [code, w(WRONG[field]), note].filter(Boolean).join(' · '));
  }
  const answer = String(props.ok || '');
  if (DONE[answer]) return w(DONE[answer]);
  throw new ApiError(409, 'refused', REFUSED[answer] ? w(REFUSED[answer]) : undefined);
}

export const signOff = (p: Project) => decide(p, { status: 'approved', seen: p.decisionKey });
export const askChanges = (p: Project, remarks: Remark[]) =>
  decide(p, { status: 'changes', remarks: JSON.stringify(remarks) });

/** What is asked before signing off: a partial package, and remarks that were not sent */
export function signOffQuestion(p: Project, unsent: number) {
  const part = partOf(p);
  return [
    part ? w('delivery.ClientProject.signOffPartialConfirm', part) : w('delivery.ClientProject.signOffConfirm'),
    unsent > 0 && w('delivery.ClientProject.signOffDropsRemarks', { n: unsent }),
  ]
    .filter(Boolean)
    .join('\n\n');
}
/** A partial package: how many shots it has, of how many */
export const partOf = (p: Project) =>
  p.delivery?.partial ? { done: p.delivery.shots || p.approved, total: p.delivery.of || p.total } : null;

/** What the client should know of a delivery besides its state */
export function deliveryNotes(p: Project): string[] {
  const d = p.delivery;
  if (!d) return [noDelivery(p)];
  const deciding = mayDecide(p);
  return [
    d.updating
      ? w('delivery.ClientProject.updatingNote')
      : p.decision === 'changes'
        ? w('delivery.ClientProject.ourTeamReceivedYourChanges')
        : deciding && w('delivery.ClientProject.reviewTheDeliveryThenSign'),
    deciding &&
      !!p.autoSignoffAt &&
      w('delivery.ClientProject.autoSignoffNote', { date: fmtMinuteBj(p.autoSignoffAt) }),
    p.archived && p.decision !== 'approved' && w('delivery.ClientProject.projectArchived'),
    d.removedAt
      ? w('delivery.ClientProject.packageRemoved')
      : p.filesDeleteAt
        ? w('delivery.ClientProject.filesDeleteAt', { date: fmtMinuteBj(p.filesDeleteAt) })
        : !!d.keepUntil && w('delivery.ClientProject.keptUntil', { date: dayOf(d.keepUntil) }),
    !!d.abandoned && w('delivery.ClientProject.theseShotsCouldNotBe') + d.abandoned.join(', '),
  ].filter(x => typeof x === 'string');
}
/** Which shots are new, changed or gone since the version before */
export function changesOf(d: Delivery): string[] {
  if (!d.changes) return [];
  const { added, revised, removed } = d.changes;
  const lines = (
    [
      ['ui.delivery.added', added],
      ['ui.delivery.revised', revised],
      ['ui.delivery.removed', removed],
    ] as const
  ).filter(([, codes]) => codes.length);
  if (!lines.length) return [w('ui.delivery.shotRevisionsMatchThePrevious')];
  return lines.map(([key, codes]) => `${w(key)} (${codes.length}) · ${codes.join(', ')}`);
}

// ---- a general project

export type Delivered = {
  id: string;
  code: string;
  title: string;
  version: number;
  body: string;
  link: string;
  files: ItemFile[];
  filesRemovedAt: string;
  /** How often changes were asked for */
  asked: number;
  deliveredAt: string;
  /** When it counts as accepted with no answer: '' when it does not; an older site does not say it */
  acceptAt?: string;
};
export type DeliveryPage = {
  production: { id: string; title: string; status: string };
  error: string;
  counts: { total: number; done: number; delivered: number; accepted: number } | null;
  dueOn: string;
  decides: boolean;
  /** How often changes may be asked for (null: no limit), and after how many days no answer counts as accepted */
  limit: number | null;
  days: number | null;
  page: number;
  pages: number;
  delivered: Delivered[];
  accepted: Delivered[];
  /** When this page was made: "Accept all" leaves what was delivered after it */
  now: string;
  deliveries: { id: string; n: number; at: string; tasks: number }[];
};
/** Until when a delivered task waits for an answer (Beijing time) */
export const answerBy = (x: Delivered) =>
  x.acceptAt ? w('common.acceptedWithNoAnswer', { date: fmtMinuteBj(x.acceptAt) }) : '';
/** After how many days no answer counts as accepted: said when a task that waits comes without its date */
export const answerDays = (d: Pick<DeliveryPage, 'days' | 'delivered'>) =>
  d.days && d.delivered.some(x => !x.acceptAt) ? w('page.client-work.auto', { n: d.days }) : '';
export const deliveryPath = (production: string, number = 1) =>
  `/client/work?production=${encodeURIComponent(production)}${number > 1 ? `&page=${number}` : ''}`;

const said = async (sent: Promise<{ ok: string }>) => {
  const { ok } = await sent;
  return ok ? w(`work.said.${ok}`) : '';
};
export const acceptAll = (d: DeliveryPage) =>
  said(postForm('/client/work/accept-all', { production: d.production.id, until: d.now }));
/** note: what should be changed; without one it is accepted */
export const answerFor = (d: DeliveryPage, x: Delivered, note = '') =>
  said(
    postForm(`/client/work/${encodeURIComponent(x.id)}/decide`, {
      production: d.production.id,
      version: String(x.version),
      decision: note ? 'return' : 'accept',
      note,
    }),
  );
