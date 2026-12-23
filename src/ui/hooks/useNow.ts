import { useEffect, useState } from 'react';

/** The time now, again every 30 s (the site's useClock) */
export function useNow(every = 30000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(i);
  }, [every]);
  return now;
}
