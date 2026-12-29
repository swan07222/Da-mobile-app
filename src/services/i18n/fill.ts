/** Index of the brace that closes the one at `open` */
function closing(s: string, open: number) {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}' && --depth === 0) return i;
  }
  return -1;
}
function options(body: string) {
  const out: Record<string, string> = {};
  let i = 0;
  while (i < body.length) {
    const open = body.indexOf('{', i);
    if (open < 0) break;
    const name = body.slice(i, open).trim();
    const end = closing(body, open);
    if (end < 0) break;
    out[name] = body.slice(open + 1, end);
    i = end + 1;
  }
  return out;
}
/** The site's message format (website core/i18n.ts): {name}, {n, plural, one {..} other {..}} (# = n), {x, select, ..} */
export function fill(s: string, vars: Record<string, unknown>): string {
  let out = '';
  let i = 0;
  while (i < s.length) {
    const open = s.indexOf('{', i);
    if (open < 0) {
      out += s.slice(i);
      break;
    }
    out += s.slice(i, open);
    const end = closing(s, open);
    if (end < 0) {
      out += s.slice(open);
      break;
    }
    const inner = s.slice(open + 1, end);
    const m = /^\s*(\w+)\s*(?:,\s*(plural|select)\s*,([\s\S]*))?$/.exec(inner);
    if (!m || !(m[1] in vars)) out += `{${inner}}`;
    else if (!m[2]) out += String(vars[m[1]] ?? '');
    else {
      const v = vars[m[1]];
      const opts = options(m[3]);
      let picked: string;
      if (m[2] === 'plural') {
        const n = Number(v);
        picked = (opts[`=${n}`] ?? (n === 1 ? opts.one : undefined) ?? opts.other ?? '').replace(/#/g, String(n));
      } else picked = opts[String(v)] ?? opts.other ?? '';
      out += fill(picked, vars);
    }
    i = end + 1;
  }
  return out;
}
