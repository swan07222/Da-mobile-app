import type React from 'react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Alert, AppState, Platform, StyleSheet, Text, View } from 'react-native';
import { currentSite } from '../../../services/config';
import { pushAvailable } from '../../../services/device';
import { chooseLang, chosenLang, type Lang, lang, onLangChosen, t, wantedLang } from '../../../services/i18n';
import { jobs } from '../../../services/jobs';
import { automaticUpdates, setAutomaticUpdates } from '../../../services/update';
import { menu, tell } from '../../components';
import { c, fs, type } from '../../theme';
import { LinkRow, st as shared, Toggle } from './parts';
import { usePush } from './usePush';

/**
 * A setting and its value, read out as one unless the value is a control: a screen reader could not reach it then. stacked: one above the other, on a narrow screen or at a large type size
 */
function Row({
  label,
  stacked,
  last,
  control,
  children,
}: {
  label: string;
  stacked: boolean;
  last?: boolean;
  control?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View
      accessible={!control}
      style={[
        shared.row,
        stacked && { flexDirection: 'column', alignItems: 'flex-start', gap: 6 },
        last && { borderBottomWidth: 0 },
      ]}
    >
      <Text style={shared.label}>{label}</Text>
      {children}
    </View>
  );
}

/** Each in its own language, for whoever cannot read the one the app is in */
const LANGUAGES: Record<Lang, string> = { zh: '中文', en: 'English' };
function pickLanguage() {
  const choose = (next: Lang | '') => {
    try {
      chooseLang(next);
    } catch {
      return tell(t.error);
    }
    // the app starts again in it (ui/app/useAppearance.ts), once no file is on its way
    if (wantedLang() !== lang && jobs().some(j => j.state !== 'over')) tell(t.languageLater);
  };
  menu(
    t.language,
    undefined,
    [
      { text: t.phoneLanguage, onPress: () => choose('') },
      { text: LANGUAGES.zh, onPress: () => choose('zh') },
      { text: LANGUAGES.en, onPress: () => choose('en') },
    ],
    t.cancel,
  );
}

/** The language, phone notifications, automatic updates (Android) and the platform's address */
export function Preferences({ stacked }: { stacked: boolean }) {
  const push = usePush();
  const language = useSyncExternalStore(onLangChosen, chosenLang);
  const [auto, setAuto] = useState<boolean | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const refresh = () => automaticUpdates().then(mode => setAuto(mode === 'unavailable' ? null : mode === 'on'));
    void refresh();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
    });
    return () => sub.remove();
  }, []);

  return (
    <View style={shared.group}>
      <LinkRow
        label={lang === 'zh' ? `${t.language} / Language` : `${t.language} / 语言`}
        note={language ? LANGUAGES[language] : t.phoneLanguage}
        stacked={stacked}
        onPress={pickLanguage}
      />
      <Row label={t.notifications} stacked={stacked} control={pushAvailable}>
        {!pushAvailable ? (
          <Text style={[st.value, stacked && st.full]}>{t.pushUnavailable}</Text>
        ) : push.busy ? (
          <ActivityIndicator color={c.ink} size="small" accessibilityLabel={t.notifications} />
        ) : (
          <Toggle label={t.notifications} value={push.on} onChange={on => void push.change(on)} />
        )}
      </Row>
      {/* iPhone: updates come from the App Store / TestFlight, not from the platform */}
      {auto !== null && (
        <View style={shared.row}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={shared.label}>{t.autoUpdates}</Text>
            <Text style={shared.hint}>{auto ? t.autoEnabled : t.autoHint}</Text>
          </View>
          <Toggle
            label={t.autoUpdates}
            value={auto}
            onChange={value => {
              setAutomaticUpdates(value)
                .then(setAuto)
                .catch(() => Alert.alert(t.updateFailed));
            }}
          />
        </View>
      )}
      <Row label={t.server} stacked={stacked} last>
        <Text style={[st.value, stacked && st.full]} numberOfLines={2}>
          {currentSite().replace(/^https?:\/\//, '')}
        </Text>
      </Row>
    </View>
  );
}

const st = StyleSheet.create({
  value: { fontSize: fs.sm, color: c.muted, maxWidth: '55%', ...type(400, true) },
  full: { maxWidth: '100%' },
});
