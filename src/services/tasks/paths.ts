/** A shot on the site: its files and forms are under this address */
export const shotPath = (org: string, id: string) => `/${encodeURIComponent(org)}/work/tasks/${encodeURIComponent(id)}`;
