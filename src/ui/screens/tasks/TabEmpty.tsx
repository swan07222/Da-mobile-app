import { w } from '../../../services/i18n';
import type { WorkTab } from '../../../services/notify';
import type { WorkPage } from '../../../services/tasks/workbench';
import { Empty } from '../../components';

/** What an empty tab says, and where to go instead (WorkPanels.tsx Empty) */
export function TabEmpty({ tab, data, go }: { tab: WorkTab; data: WorkPage; go: (t: WorkTab) => void }) {
  const n = (k: WorkTab) => data.tabs.find(x => x.key === k)?.n || 0;
  const text: Record<WorkTab, [string, string]> = {
    todo: [w('page.org-work.nothingToDoRightNow'), w('page.org-work.newAssignmentsAppearHereRejected')],
    fix: [w('page.org-work.noFixesNeeded'), w('page.org-work.whenTheDispatcherRejectsA')],
    review: [w('page.org-work.nothingWaitingForReview'), w('page.org-work.packagesYouUploadAppearHere')],
    approved: [w('page.org-work.noApprovedTasksYet'), w('page.org-work.approvedWorkIsListedHere')],
    final: [w('page.org-work.noClientApprovedTasksYet'), w('page.org-work.clientApprovedWorkIsListedHere')],
  };
  let action: [string, WorkTab] | null = null;
  if ((tab === 'todo' || tab === 'review') && n('fix') > 0)
    action = [w('page.org-work.openNeedsFix', { n: n('fix') }), 'fix'];
  else if (tab === 'fix' || tab === 'review')
    action = [
      n('todo') ? w('page.org-work.takeANewTaskFrom', { n: n('todo') }) : w('page.org-work.backToToDo'),
      'todo',
    ];
  else if (tab === 'approved' && n('review') > 0)
    action = [w('page.org-work.seeWhatIsInReview', { n: n('review') }), 'review'];
  return (
    <Empty
      title={text[tab][0]}
      text={text[tab][1]}
      action={action?.[0]}
      onAction={action ? () => go(action[1]) : undefined}
    />
  );
}
