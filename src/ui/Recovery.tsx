import React from 'react';
import { Alert, Platform, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { reportFailure } from '../services/diagnostics';
import { installedVersion } from '../services/api';
import { lang, t } from '../services/i18n';
import { c } from './theme';
import { Button } from './components';

// Only send a fixed error category with consent. Never copy exception messages, stack traces or account data.
export default class Recovery extends React.Component<React.PropsWithChildren, { failed: boolean }> {
  state = { failed: false };
  private incident = '';

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    const kind = ['TypeError', 'RangeError', 'ReferenceError', 'SyntaxError'].includes(error?.name)
      ? error.name
      : 'Error';
    reportFailure('render', error);
    this.incident = [
      new Date().toISOString(),
      'Model3D ' + installedVersion,
      Platform.OS + ' ' + Platform.Version,
      lang,
      'Render ' + kind,
    ].join(' · ');
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: c.bg }}>
        <Text style={{ fontSize: 20, color: c.ink }}>{t.screenError}</Text>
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
