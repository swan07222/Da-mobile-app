import { useEffect, useRef, useState } from 'react';
import { Image, type ImageProps } from 'react-native';
import { freshImage, siteImage } from '../../services/api';
import { observeConnection } from '../../services/online';

/**
 * A picture of the site that only signed-in people may see. The access token it is fetched with lasts minutes: a token that
 * has run out is renewed first, and a picture that fails is asked for once more when there is a newer token by then, and again
 * when the connection comes back. Without a connection it is the one the phone kept.
 */
export function SiteImage({
  path,
  onFail,
  ...rest
}: Omit<ImageProps, 'source'> & { path: string; onFail?: () => void }) {
  const [shown, setShown] = useState(() => ({ path, source: siteImage(path) }));
  const again = useRef('');
  const missing = useRef(false);
  const [attempt, setAttempt] = useState(0);
  // kept while it is shown: a new source object with a newer token would fetch the same picture again
  const source = shown.path === path ? shown.source : undefined;
  useEffect(
    () =>
      observeConnection(on => {
        if (!on || !missing.current) return;
        missing.current = false;
        setShown(old => ({ ...old, source: undefined }));
        setAttempt(n => n + 1);
      }),
    [],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: another attempt is a reason to ask again
  useEffect(() => {
    if (source) return;
    let mounted = true;
    freshImage(path).then(
      next => mounted && next && setShown({ path, source: next }),
      () => {
        if (!mounted) return;
        missing.current = true;
        onFail?.();
      },
    );
    return () => {
      mounted = false;
    };
  }, [path, source, onFail, attempt]);
  function failed() {
    const used = source?.headers.Authorization;
    const now = siteImage(path);
    // (an empty one: there was no connection, and the phone had not kept the picture)
    if (used && again.current !== path && now?.headers.Authorization !== used) {
      again.current = path;
      setShown({ path, source: now });
    } else {
      missing.current = true;
      onFail?.();
    }
  }
  // Android's image view compares addresses only: the same address with a newer token is fetched by a new view alone
  return <Image key={source?.headers.Authorization} {...rest} source={source} onError={failed} />;
}
