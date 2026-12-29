/** Who wants to hear of something: watch gives the function that stops it; tell calls each, in the order they came */
export function createListeners<Args extends unknown[] = []>() {
  const heard = new Set<(...args: Args) => void>();
  return {
    watch(f: (...args: Args) => void) {
      heard.add(f);
      return () => {
        heard.delete(f);
      };
    },
    tell(...args: Args) {
      for (const f of heard) f(...args);
    },
  };
}
