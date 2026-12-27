import { w } from '../../../services/i18n';
import type { useFiles } from '../../hooks/useFiles';

export const noClient = () => w('briefs.parts.notFilled');
/** The brief's files on their way (ui/hooks/useFiles.ts) */
export type BriefFiles = ReturnType<typeof useFiles>;
