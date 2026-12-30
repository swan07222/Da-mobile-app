// Reads something again whenever it is asked to, for what the whole app shows (the menu of the site: ui/app/usePlaces.ts)

/**
 * One read at a time, and not at once after another. What is asked for before one begins is that one; what is asked for while one
 * runs is one more after it: a busy work group neither puts it off for ever nor throws its answers away. A read that failed is
 * tried again by itself.
 */
export function createReader(read: () => Promise<void>, { settle = 500, between = 2000, retry = 15_000 } = {}) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** One is about to begin; one is running; one more was asked for meanwhile */
  let due = false;
  let running = false;
  let again = false;
  let stopped = false;
  let ended = 0;
  const wait = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(run, ms);
  };
  const soon = () => {
    due = true;
    wait(Math.max(settle, ended + between - Date.now()));
  };
  async function run() {
    due = false;
    again = false;
    running = true;
    const done = await read().then(
      () => true,
      () => false,
    );
    running = false;
    ended = Date.now();
    if (stopped) return;
    if (again) soon();
    else if (!done) wait(retry);
  }
  return {
    ask() {
      if (stopped || due) return;
      if (running) again = true;
      else soon();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
