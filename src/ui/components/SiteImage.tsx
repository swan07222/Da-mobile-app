import { useEffect, useRef, useState } from 'react';
import { Image, type ImageProps } from 'react-native';
import { freshImage, siteImage } from '../../services/api';

/**
 * A picture of the site that only signed-in people may see. The access token it is fetched with lasts minutes: a token that
 * has run out is renewed first, and a picture that fails is asked for once more when there is a newer token by then.
 */
export function SiteImage({
  path,
  onFail,
  ...rest
}: Omit<ImageProps, 'source'> & { path: string; onFail?: () => void }) {
  const [shown, setShown] = useState(() => ({ path, source: siteImage(path) }));
  const again = useRef('');
  // kept while it is shown: a new source object with a newer token would fetch the same picture again
  const source = shown.path === path ? shown.source : undefined;
  useEffect(() => {
    if (source) return;
    let mounted = true;
    freshImage(path).then(
      next => mounted && next && setShown({ path, source: next }),
      () => mounted && onFail?.(),
    );
    return () => {
      mounted = false;
    };
  }, [path, source, onFail]);
  function failed() {
    const used = source?.headers.Authorization;
    const now = siteImage(path);
    if (again.current !== path && now?.headers.Authorization !== used) {
      again.current = path;
      setShown({ path, source: now });
    } else onFail?.();
  }
  // Android's image view compares addresses only: the same address with a newer token is fetched by a new view alone
  return <Image key={source?.headers.Authorization} {...rest} source={source} onError={failed} />;
}
