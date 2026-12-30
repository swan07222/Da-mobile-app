/** React's hooks for one component without a screen. mount(use) runs it and again after every change; now() is what it gave last */
function hooks() {
  const kept = [];
  let at = 0;
  let use;
  let result;
  const effects = [];
  let drawing = false;
  let stale = false;
  const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  const slot = make => {
    const i = at++;
    kept[i] ??= make();
    return kept[i];
  };
  function draw() {
    if (drawing) {
      stale = true;
      return;
    }
    drawing = true;
    do {
      stale = false;
      at = 0;
      result = use();
      for (const run of effects.splice(0)) run();
    } while (stale);
    drawing = false;
  }
  const memo = (make, deps) => {
    const s = slot(() => ({}));
    if (!same(s.deps, deps)) Object.assign(s, { deps, value: make() });
    return s.value;
  };
  const effect = (run, deps) => {
    const s = slot(() => ({}));
    if (deps && same(s.deps, deps)) return;
    s.deps = deps;
    effects.push(() => {
      s.end?.();
      s.end = run();
    });
  };
  return {
    react: {
      useState(first) {
        const s = slot(() => {
          const own = { value: typeof first === 'function' ? first() : first };
          own.set = next => {
            const value = typeof next === 'function' ? next(own.value) : next;
            if (Object.is(value, own.value)) return;
            own.value = value;
            draw();
          };
          return own;
        });
        return [s.value, s.set];
      },
      useRef: first => slot(() => ({ current: first })),
      useMemo: memo,
      useCallback: (fn, deps) => memo(() => fn, deps),
      useEffect: effect,
      useLayoutEffect: effect,
      useSyncExternalStore(watch, get) {
        const s = slot(() => ({}));
        s.value = get();
        effect(
          () =>
            watch(() => {
              if (!Object.is(get(), s.value)) draw();
            }),
          [watch],
        );
        return s.value;
      },
    },
    mount(run) {
      use = run;
      draw();
      return { now: () => result, again: draw };
    },
    unmount() {
      for (const s of kept) s?.end?.();
    },
  };
}

/** Timers that run when they are told to: pass(ms) lets that much time go by */
function clock() {
  let now = 1_000_000;
  const waiting = new Map();
  let id = 0;
  const settle = () => new Promise(resolve => setImmediate(resolve));
  return {
    globals: {
      setTimeout(run, ms = 0) {
        waiting.set(++id, { run, at: now + ms });
        return id;
      },
      clearTimeout: key => waiting.delete(key),
      Date: { now: () => now },
    },
    async pass(ms) {
      const end = now + ms;
      await settle();
      for (;;) {
        const next = [...waiting].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        now = next[1].at;
        waiting.delete(next[0]);
        next[1].run();
        await settle();
      }
      now = end;
    },
  };
}

module.exports = { hooks, clock };
