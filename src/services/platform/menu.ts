import type { MenuRequest } from './menuTypes';

// Other platforms use MenuHost.
export function showNativeMenu(_request: MenuRequest) {
  return false;
}
