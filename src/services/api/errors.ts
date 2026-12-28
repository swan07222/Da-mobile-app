export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message?: string,
    /** The most the site takes, when that is why it refused: bytes in a file, or in a day */
    public max?: number,
  ) {
    super(message || code);
  }
}

/** No answer, or the server's own failure (5xx): not a refused sign-in */
export const unreachable = (e: unknown) => e instanceof ApiError && (e.status === 0 || e.status >= 500);

/** The site answered, but could not do it: its own failure, not the connection's */
export const serverFailed = (e: unknown) => e instanceof ApiError && e.status >= 500;

/** A failed request in words for the person: the server's own message, else a network or generic one */
export function errorText(e: unknown, network: string, generic = network): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return network;
    if (e.message && e.message !== e.code) return e.message;
    return generic;
  }
  return generic;
}
