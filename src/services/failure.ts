// What went wrong with a request, in words for the person: the site's own reason, else whose failure it was
import { errorText, serverFailed } from './api';
import { t } from './i18n';

export const failureText = (e: unknown) => errorText(e, t.network, serverFailed(e) ? t.serverError : t.error);
