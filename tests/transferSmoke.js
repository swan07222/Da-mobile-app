// Test-only entry point for a separate .smoke Android application. Loopback data only.

import { registerRootComponent } from 'expo';
import React, { useState } from 'react';
import { AppState, Button, Text, View } from 'react-native';
import { signIn } from './src/services/api';
import { beginTransfer } from './src/services/background';
import { saveSite } from './src/services/config';
import { download, localFile } from './src/services/files';
import { uploadResult } from './src/services/tasks/upload';

const origin = 'http://127.0.0.1:18572';
function Smoke() {
  const [step, setStep] = useState('Ready');
  async function run(upload) {
    const ctrl = new AbortController();
    let lease;
    try {
      setStep('Starting');
      await saveSite(origin);
      await signIn('test@example.test', 'synthetic');
      const file = localFile(['smoke'], 'test.zip');
      lease = await beginTransfer(ctrl, upload);
      const progress = pct => {
        setStep(String(pct));
        lease.progress(pct);
      };
      if (!upload) {
        await download('/test.zip', file, fraction => progress(Math.floor(fraction * 100)), ctrl.signal, {
          size: 8388608,
        });
      } else {
        await uploadResult(
          'group',
          'sample',
          { uri: file.uri, name: 'test.zip', size: file.size, modified: 1 },
          ctrl.signal,
          p => progress(Math.floor((p.received * 100) / p.total)),
        );
      }
      const result = (upload ? 'Upload' : 'Download') + '-' + AppState.currentState;
      setStep(result);
      await fetch(origin + '/result/' + result);
    } catch (e) {
      setStep('Failed ' + String(e));
      await fetch(origin + '/failed/' + encodeURIComponent(String(e))).catch(() => {});
    } finally {
      lease?.finish();
    }
  }
  return React.createElement(
    View,
    { style: { paddingTop: 120 } },
    React.createElement(Text, null, step),
    React.createElement(Button, { title: 'Download', onPress: () => run(false) }),
    React.createElement(Button, { title: 'Upload', onPress: () => run(true) }),
  );
}
registerRootComponent(Smoke);
