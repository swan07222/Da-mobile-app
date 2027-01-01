// Which addresses are the platform's own: the sign-in token and the page shown in the app go nowhere else

/**
 * A path the site's address may be put in front of: "/chat/files/3/7?a=1". It begins with one "/", so nothing in it can
 * name another host ("@host/x", "//host/x", "https://host/x"), and has no backslash (read as "/" by a phone) and no
 * control character. '' for anything else.
 */
export const sitePath = (p: unknown) =>
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is refused
  typeof p === 'string' && /^\/(?![/\\])[^\\\u0000-\u001f\u007f]*$/.test(p) ? p : '';

/** Only a path on the platform itself, as the site writes one: "/briefs/b-1", never "//host", "https://…" or one with a space */
export const safePath = (p: unknown) => (/^\S+$/.test(sitePath(p)) ? (p as string) : '');

const PORT = { http: ':80', https: ':443' } as const;
/** "https://host[:port]" of an address, without the port its scheme has anyway; '' when it has a user name or is no web address */
function originOf(url: string) {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is refused
  if (typeof url !== 'string' || /[\s\\\u0000-\u001f\u007f]/.test(url)) return '';
  const m = /^(https?):\/\/([^/?#]+)(?:[/?#]|$)/i.exec(url);
  if (!m || m[2].includes('@')) return '';
  const scheme = m[1].toLowerCase() as keyof typeof PORT;
  const host = m[2].toLowerCase();
  return `${scheme}://${host.endsWith(PORT[scheme]) ? host.slice(0, -PORT[scheme].length) : host}`;
}

/** Whether an address a page moved to is one of the site (site: "https://host[:port]", as services/config.ts keeps it) */
export const sameOrigin = (url: string, site: string) => !!site && originOf(url) === originOf(site);
