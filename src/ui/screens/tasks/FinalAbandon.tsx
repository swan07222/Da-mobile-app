import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { w } from '../../../services/i18n';
import { Button, Input } from '../../components';
import { c, fs, r as radius, type } from '../../theme';

/** Giving a shot up for good, with the reason the client reads */
export function FinalAbandon({ busy, send }: { busy: boolean; send: (reason: string) => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  return (
    <View style={{ gap: 8 }}>
      <Button
        kind="danger"
        title={`${w('common.finalAbandon')} ${open ? '▴' : '▾'}`}
        onPress={() => setOpen(v => !v)}
      />
      {open && (
        <View style={st.finalBox}>
          <Text style={st.label}>{w('workbench.Row.reasonForFinalAbandon')}</Text>
          <Input multiline maxLength={300} value={reason} onChangeText={setReason} />
          <Text style={st.small}>{w('workbench.Row.clientReadsReason')}</Text>
          <Button
            kind="danger"
            title={w('workbench.Row.moveToFinalAbandonBox')}
            disabled={!reason.trim()}
            busy={busy}
            onPress={() => send(reason.trim())}
          />
        </View>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  small: { fontSize: fs.xs, color: c.muted, lineHeight: 17, ...type(400) },
  label: { fontSize: fs.sm, color: c.text2, ...type(600) },
  finalBox: {
    gap: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: c.badLine,
    backgroundColor: c.badSoft,
    borderRadius: radius,
  },
});
