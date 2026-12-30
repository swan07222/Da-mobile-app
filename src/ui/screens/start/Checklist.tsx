// The newcomer's steps, as the site keeps them: each opens after the one before
import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import { type Checklist as List, loadChecklist, type Step, stepTarget, TOOL_PATH } from '../../../services/features';
import { t } from '../../../services/i18n';
import { go, routeOf } from '../../../services/notify';
import { Button, FileRow, Icon, PageScreen, words } from '../../components';
import { useFiles } from '../../hooks/useFiles';
import { useRemote } from '../../hooks/useRemote';
import { c } from '../../theme';

const open = (path: string) => {
  const route = routeOf(path);
  if (route) go(route);
};

export default function Checklist({ navigation }: { navigation: { setOptions: (o: { title: string }) => void } }) {
  const of = useRemote<List>(loadChecklist);
  const title = of.d?.title;
  useEffect(() => {
    if (title) navigation.setOptions({ title });
  }, [title, navigation]);
  return <PageScreen of={of}>{d => <Steps d={d} />}</PageScreen>;
}

function Steps({ d }: { d: List }) {
  const files = useFiles('kit:', d.title || '', { name: 'Checklist' });
  const tool = 'model3d-packing-kit.zip';
  const press = (step: Step) => {
    const to = stepTarget(step);
    if (to === 'tool') files.get('tool', TOOL_PATH, tool);
    else if (to) go(to);
  };
  return (
    <>
      <Text style={words.lead}>{d.progress}</Text>
      {d.steps.map((step, i) =>
        // a finished step is a line: what it asked is done. Its guide stays a tap away
        step.state === 'done' ? (
          <Pressable
            key={step.key}
            style={[words.card, { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 }]}
            disabled={!step.guide}
            onPress={() => open(step.guide)}
            accessibilityRole={step.guide ? 'link' : 'text'}
            accessibilityLabel={`${i + 1}. ${step.title}, ${step.stateLabel}`}
          >
            <Icon name="check" size={18} color={c.online} />
            <Text style={[words.meta, { flex: 1 }]}>{`${i + 1}. ${step.title}`}</Text>
            {!!step.guide && <Icon name="chevron" size={16} color={c.muted} />}
          </Pressable>
        ) : (
          <View key={step.key} style={[words.card, step.state === 'current' && { borderColor: c.ink }]}>
            <Text style={[words.who, step.state === 'locked' && { color: c.muted }]}>{`${i + 1}. ${step.title}`}</Text>
            <Text style={words.meta}>{step.stateLabel}</Text>
            {step.state !== 'locked' && <Text style={words.note}>{step.body}</Text>}
            {step.state === 'current' && step.href === TOOL_PATH && <Text style={words.meta}>{t.toolOnComputer}</Text>}
            {!!step.note && <Text style={[words.meta, { color: c.warn }]}>{step.note}</Text>}
            {step.state === 'current' && step.href === TOOL_PATH && files.job('tool') && (
              <FileRow name={tool} job={files.job('tool')} onPress={() => press(step)} />
            )}
            {step.state === 'current' && <Button title={step.action} onPress={() => press(step)} />}
            {step.state !== 'locked' && !!step.guide && (
              <Button kind="link" small title={step.guideLabel} onPress={() => open(step.guide)} />
            )}
          </View>
        ),
      )}
      {!!d.tutorials && <Button kind="ghost" title={d.tutorials} onPress={() => open('/tutorials')} />}
    </>
  );
}
