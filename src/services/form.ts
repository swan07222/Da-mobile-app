/** Fields as an urlencoded form body (no URLSearchParams: React Native's is incomplete) */
export const encodeForm = (fields: Record<string, string>) =>
  Object.entries(fields)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
export const FORM_TYPE = { 'Content-Type': 'application/x-www-form-urlencoded' };
