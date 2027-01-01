import * as Clipboard from 'expo-clipboard';
import React from 'react';
import { Alert, Platform, Text, View } from 'react-native';
import { installedVersion } from '../../services/api';
import { errorKind, reportFailure } from '../../services/diagnostics';
import { lang, t } from '../../services/i18n';
import { c, fs } from '../theme';
import { Button } from './Button';

// Only send a fixed error category with consent. Never copy exception messages, stack traces or account data.
export default class Recovery extends React.Component<React.PropsWithChildren, { failed: boolean }> {
  state = { failed: false };
  private incident = '';

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    reportFailure('render', error);
    this.incident = [
      new Date().toISOString(),
      'Model3D ' + installedVersion,
      Platform.OS + ' ' + Platform.Version,
      lang,
      'Render ' + errorKind(error),
    ].join(' · ');
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: c.bg }}>
        <Text style={{ fontSize: fs.lg, color: c.ink }}>{t.screenError}</Text>
        <Button title={t.retry} onPress={() => this.setState({ failed: false })} />
        <Button
          title={t.diagnostics}
          kind="ghost"
          onPress={() => {
            Clipboard.setStringAsync(this.incident).then(
              () => Alert.alert(t.copiedInfo),
              () => Alert.alert(t.error),
            );
          }}
        />
      </View>
    );
  }
}
