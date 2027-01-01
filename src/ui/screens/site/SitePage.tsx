import { useHeaderHeight } from '@react-navigation/elements';
import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Linking, Networking, View } from 'react-native';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import { clientHeaders, post } from '../../../services/api';
import { currentSite } from '../../../services/config';
import { fetchFile } from '../../../services/fetchFile';
import { failureText } from '../../../services/failure';
import { t } from '../../../services/i18n';
import { pathAfterLogin, safePath } from '../../../services/notify';
import { samePage } from '../../../services/places';
import { sameOrigin } from '../../../services/sitePath';
import { Empty, KeyboardScreen } from '../../components';
import { useAlive } from '../../hooks/useAlive';
import { useJobs } from '../../hooks/useJobs';
import { c, dark } from '../../theme';

/** Sent to the sign-in page again so soon after a new sign-in: something else is wrong */
const AGAIN_MS = 20_000;
/** One load is told of more than once */
const TWICE_MS = 2000;

// The site leaves its own bar and menu out for the app (html.in-phone-app in its base.css), and takes the phone's light or dark.
// The page may not have its first element yet when this runs. Its pages change in place: the app is told each one's title.
const BEFORE = `(function () {
  try { localStorage.setItem('m3d.theme', '${dark ? 'dark' : 'light'}'); } catch (e) {}
  function named() { window.ReactNativeWebView.postMessage(document.title); }
  document.addEventListener('DOMContentLoaded', function () {
    var title = document.querySelector('title');
    if (title) new MutationObserver(named).observe(title, { childList: true });
    named();
  });
  function mark() {
    var page = document.documentElement;
    if (page) page.classList.add('in-phone-app');
    return !!page;
  }
  if (mark()) return;
  var wait = new MutationObserver(function () { if (mark()) wait.disconnect(); });
  wait.observe(document, { childList: true });
})(); true;`;

/**
 * A page of the site the app has no screen of its own for, signed in as the person: the site gives the app an address that
 * works once, within a minute, for a sign-in that ends with the app's. Pages of the site stay here; anything else opens in the
 * phone's browser.
 */
export default function SitePage({
  path,
  title,
  navigation,
}: {
  path: string;
  title: string;
  navigation: { setOptions: (o: object) => void; isFocused: () => boolean };
}) {
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const web = useRef<ComponentRef<typeof WebView>>(null);
  const canGoBack = useRef(false);
  const shown = useRef(path);
  const entered = useRef(0);
  const sentOut = useRef({ url: '', at: 0 });
  const stopped = useRef(0);
  const alive = useAlive();
  const headerHeight = useHeaderHeight();
  useJobs('page:');

  const enter = useCallback(
    async (next: string) => {
      entered.current = Date.now();
      setError('');
      setAddress('');
      try {
        const { url } = await post<{ url: string }>('/api/v1/auth/web-ticket', { next });
        if (!safePath(url)) throw new Error('Invalid reply');
        if (alive.current) setAddress(currentSite() + url);
      } catch (e) {
        if (alive.current) setError(failureText(e));
      }
    },
    [alive],
  );
  useEffect(() => {
    void enter(path);
    // The page's sign-in stays with the page: nothing else on the phone sends its cookies
    return () => Networking.clearCookies(() => {});
  }, [enter, path]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isFocused() || !canGoBack.current) return false;
      web.current?.goBack();
      return true;
    });
    return () => sub.remove();
  }, [navigation]);

  const pathOf = (url: string) => (url.startsWith(currentSite() + '/') ? url.slice(currentSite().length) : '');
  /** Anything that is not the site's opens in the phone's browser (once, when asked twice for the same load) */
  function outside(url: string) {
    if (!/^(?:https?|mailto|tel):/i.test(url)) return;
    if (sentOut.current.url === url && Date.now() - sentOut.current.at < TWICE_MS) return;
    sentOut.current = { url, at: Date.now() };
    Linking.openURL(url).catch(() => {});
  }
  function moved(e: WebViewNavigation) {
    // Android loads a page the app took too long to refuse (onShouldStartLoadWithRequest below): it is stopped here,
    // and the page they were on is opened again
    if (/^https?:/i.test(e.url) && !sameOrigin(e.url, currentSite())) {
      web.current?.stopLoading();
      outside(e.url);
      const since = Date.now() - stopped.current;
      if (since < TWICE_MS) return;
      stopped.current = Date.now();
      // (a page of the site that leaves it by itself would be opened again without end)
      if (since > AGAIN_MS) void enter(shown.current);
      else setError(t.error);
      return;
    }
    const at = pathOf(e.url);
    // (saved a form on the page it began with: Back leads out, not through every time it was saved)
    canGoBack.current = e.canGoBack && !samePage(at, path);
    if (/^\/login(?:[/?#]|$)/.test(at)) {
      // its sign-in ran out: a new one, and on to where they were going
      if (Date.now() - entered.current > AGAIN_MS) void enter(pathAfterLogin(at) || shown.current);
      else setError(t.error);
      return;
    }
    if (at && !at.startsWith('/auth/ticket')) shown.current = at;
  }
  /** "Page · section · company". The page it began with keeps the name it was opened by */
  function named(url: string, full: string) {
    const name = (title && samePage(pathOf(url), path) && title) || full.split(' · ')[0];
    if (name) navigation.setOptions({ title: name });
  }

  if (error) return <Empty title={error} action={t.retry} onAction={() => void enter(shown.current)} />;
  if (!address) return <Empty busy />;
  return (
    // the page's bar of buttons stays above the keyboard, and what it says with it
    <KeyboardScreen offset={headerHeight}>
      <WebView
        ref={web}
        source={{
          uri: address,
          headers: {
            'X-M3D-Client': clientHeaders['X-M3D-Client'],
            'Accept-Language': clientHeaders['Accept-Language'],
          },
        }}
        incognito
        allowsBackForwardNavigationGestures
        setSupportMultipleWindows={false}
        injectedJavaScriptBeforeContentLoaded={BEFORE}
        startInLoadingState
        renderLoading={() => (
          <View style={{ position: 'absolute', inset: 0, backgroundColor: c.bg }}>
            <Empty busy />
          </View>
        )}
        renderError={() => <Empty title={t.network} action={t.retry} onAction={() => void enter(shown.current)} />}
        onNavigationStateChange={moved}
        onMessage={({ nativeEvent }) => named(nativeEvent.url, nativeEvent.data)}
        onShouldStartLoadWithRequest={({ url, isTopFrame }) => {
          if (pathOf(url) || isTopFrame === false || url === 'about:blank') return true;
          outside(url);
          return false;
        }}
        // The phone's memory ran out while it was in the background
        onRenderProcessGone={() => void enter(shown.current)}
        onContentProcessDidTerminate={() => web.current?.reload()}
        downloadingMessage={t.downloading}
        onFileDownload={({ nativeEvent }) => {
          const at = pathOf(nativeEvent.downloadUrl);
          if (!at) return;
          const name = decodeURIComponent(at.split(/[?#]/)[0].split('/').pop() || 'file');
          void fetchFile({ id: `page:${at}`, title: '', name, to: null }, at, ['files', 'page', at]);
        }}
        style={{ flex: 1, backgroundColor: c.bg }}
      />
    </KeyboardScreen>
  );
}
