import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { w } from '../../../services/i18n';
import { Button, FoldLine, Input } from '../../components';
import { c, fs, type } from '../../theme';

/** Under a rejection: ask another reviewer to look, once per version */
export function Appeal({ busy, send }: { busy: boolean; send: (reason: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  return (
    <View style={{ marginTop: 10 }}>
      <FoldLine title={w('workbench.Row.disagreeAskAnotherReviewerTo')} open={open} onPress={() => setOpen(v => !v)} />
      {open && (
        <View style={{ gap: 8, marginTop: 8 }}>
          <Text style={st.small}>{w('workbench.Row.appealPausesClock')}</Text>
          <Input
            multiline
            maxLength={500}
            value={reason}
            onChangeText={setReason}
            placeholder={w('workbench.Row.whyYouDisagreeEG')}
            accessibilityLabel={w('workbench.Row.whyYouDisagree')}
          />
          <Button
            kind="ghost"
            title={w('workbench.Row.askForASecondCheck')}
            busy={busy}
            disabled={!reason.trim()}
            onPress={() => send(reason.trim()).then(() => setReason(''))}
            style={{ alignSelf: 'flex-start' }}
          />
          <Text style={st.small}>{w('workbench.Row.oncePerVersionYouCan')}</Text>
        </View>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  small: { fontSize: fs.xs, color: c.muted, lineHeight: 17, ...type(400) },
});
