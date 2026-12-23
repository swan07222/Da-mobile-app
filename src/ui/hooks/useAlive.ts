import { useEffect, useRef } from 'react';

/** Whether the screen is still mounted, for work that finishes after an await */
export function useAlive() {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return alive;
}
