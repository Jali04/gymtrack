import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { fold } from '../../core/exercises';
import { BLOCKS, cleanOptions, fieldsOf, MAX_BLOCKS, MAX_FIELD_NAME, MAX_NAME, MAX_OPTIONS, mergeFields, sportOf, unitsOf, type Block, type Field } from '../../core/sports';
import type { Sport } from '../../core/types';
import { uid } from '../../core/workout';
import { BLOCK_NAME, fieldName, sampleFields, SAMPLES, SPORT_ICON_NAME, SPORT_ICONS, type Sample, type SportIcon } from '../../features/sports';
import { haptic } from '../../lib/haptics';
import { t, type TextKey } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { changeSport, deleteSport, patchSport, saveSport } from '../../state/sports';
import { fullLibrary, sportsReady, useApp } from '../../state/store';
import { Chip, Chips } from '../../ui/Chip';
import { confirm } from '../../ui/dialogs';
import { FormPage } from '../../ui/FormPage';
import { Button, Card, Icon, Tap, Text } from '../../ui/kit';
import { Segments } from '../../ui/Segments';
import { TextField } from '../../ui/TextField';
import { radius, space, TOUCH, useColors } from '../../ui/theme';

const PREVIEW: Record<Block, TextKey> = { distance: 'blockDistanceHint', rounds: 'blockNumber', counter: 'blockNumber', grade: 'gradeExample', focus: 'blockFocusHint' };

interface FormState {
  name: string;
  icon: string;
  domain: Sport['domain'];
  blocks: Block[];
  counter: string;
  unit: 'km' | 'm';
  options: string;
}

function startOf(sport: Sport | undefined, sample: Sample | undefined): FormState {
  const fields = sport ? fieldsOf(sport.fields) : sample ? sampleFields(sample) : [];
  const of = (kind: Block) => fields.find((f) => f.kind === kind);
  return {
    name: sport?.name ?? (sample ? t(SPORT_ICON_NAME[sample]) : ''), icon: sport?.icon ?? sample ?? 'other', domain: sport?.domain ?? 'gym',
    blocks: fields.map((f) => f.kind), counter: of('counter')?.name ?? '', unit: of('distance')?.unit ?? 'km', options: of('focus')?.options?.join(', ') ?? '',
  };
}

export default function EditSport() {
  const { id, sample } = useLocalSearchParams<{ id?: string; sample?: string }>();
  const library = useApp(fullLibrary);
  const ready = useApp(sportsReady);
  const [old] = useState(() => sportOf(library, id));
  const [before] = useState(() => startOf(old, SAMPLES.find((x) => x === sample)));
  const [form, setForm] = useState(before);
  const live = useApp((s) => !!old && s.unit?.sportId === old.id);
  const [tried, setTried] = useState(false);
  const left = useRef(false);
  const edit = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));

  const options = cleanOptions(form.options.split(','));
  const error = !form.name.trim() ? t('nameMissing')
    : form.blocks.includes('counter') && !form.counter.trim() ? t('counterMissing')
    : form.blocks.includes('focus') && !options.length ? t('focusMissing') : null;

  // Eine bestehende Kennung bleibt: Daran hängen die eingetragenen Werte.
  const fields: Field[] = form.blocks.map((kind) => ({
    id: fieldsOf(old?.fields).find((f) => f.kind === kind)?.id ?? kind, kind,
    ...(kind === 'counter' && { name: form.counter.trim() }),
    ...(kind === 'distance' && { unit: form.unit }),
    ...(kind === 'focus' && { options }),
  }));

  const full = form.blocks.length >= MAX_BLOCKS;
  const toggle = (kind: Block) => {
    if (form.blocks.includes(kind)) return edit({ blocks: form.blocks.filter((x) => x !== kind) });
    if (full) {
      haptic.warning();
      return AccessibilityInfo.announceForAccessibility(t('blocksHint', { n: MAX_BLOCKS }));
    }
    edit({ blocks: BLOCKS.filter((x) => x === kind || form.blocks.includes(x)) });
  };

  const back = () => {
    if (left.current) return;
    left.current = true;
    router.back();
  };
  const leave = (action: () => void) => {
    if (left.current) return;
    haptic.success();
    action();
    void syncNow();
    back();
  };
  const cancel = () => {
    if (JSON.stringify(form) !== JSON.stringify(before)) confirm(t('discardChanges'), '', t('intervalDiscard'), back, true, t('keepEditing'));
    else back();
  };
  const save = () => {
    if (error) {
      haptic.warning();
      setTried(true);
      return AccessibilityInfo.announceForAccessibility(error);
    }
    const next = { name: form.name.trim(), icon: form.icon, domain: form.domain, fields: mergeFields(old, fields), draft: false };
    const write = () => leave(() => (old ? changeSport(old, { ...old, ...next }) : saveSport({ ...next, id: `sport_${uid()}`, archived: false })));
    const twin = form.name === before.name && old ? undefined : library.sports?.find((x) => x.id !== old?.id && !x.draft && fold(x.name) === fold(form.name));
    if (twin) confirm(t('nameTaken', { name: twin.name }), '', t('saveAnyway'), write);
    else write();
  };

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <FormPage title={t(old ? 'editSport' : 'newSport')} action={t(old?.draft ? 'draftAccept' : 'save')} disabled={!ready} error={tried ? error : null} onCancel={cancel} onSave={save}>
        <TextField label={t('sportName')} defaultValue={before.name} onChangeText={(name) => edit({ name })} maxLength={MAX_NAME} autoCorrect={false} autoFocus={!old && !sample} />
        <Part title={t('sportIcon')}>
          <Chips>
            {(Object.keys(SPORT_ICONS) as SportIcon[]).map((key) => <IconChoice key={key} icon={key} on={form.icon === key} onPress={() => edit({ icon: key })} />)}
          </Chips>
        </Part>
        <Part title={t('sportBlocks')} hint={t('blocksHint', { n: MAX_BLOCKS })} strong={full}>
          <Chips>
            {BLOCKS.map((kind) => <Chip key={kind} label={t(BLOCK_NAME[kind])} mark="✓" on={form.blocks.includes(kind)} disabled={full && !form.blocks.includes(kind)} onPress={() => toggle(kind)} />)}
          </Chips>
        </Part>
        {form.blocks.includes('distance') && (
          <Part title={t('runDistance')}>
            <Segments options={[['km', t('kilometres')], ['m', t('metres')]]} value={form.unit} onChange={(unit) => edit({ unit })} label={t('runDistance')} />
          </Part>
        )}
        {form.blocks.includes('counter') && <TextField label={t('counterName')} defaultValue={form.counter} onChangeText={(counter) => edit({ counter })} maxLength={MAX_FIELD_NAME} />}
        {form.blocks.includes('focus') && <TextField label={t('focusOptions', { n: MAX_OPTIONS })} defaultValue={form.options} onChangeText={(text) => edit({ options: text })} maxLength={200} />}
        <Part title={t('sportCounts')} hint={t(form.domain === 'gym' ? 'sportCountsGym' : 'sportCountsMobility')}>
          <Segments options={[['gym', t('sportTraining')], ['mobility', t('areaMobility')]]} value={form.domain} onChange={(domain) => edit({ domain })} label={t('sportCounts')} />
        </Part>
        <Card style={{ gap: space.m }}>
          <Text variant="label" color="accentText">{t('sportPreview')}</Text>
          {[[t('duration'), t('minutes')], ...fields.map((f) => [f.kind === 'counter' && !f.name ? t('blockCounter') : fieldName(f), f.kind === 'focus' && options.length ? options.join(', ') : f.kind === 'distance' ? f.unit! : t(PREVIEW[f.kind])]), [t('unitEffort'), t('effortRange')]].map(([name, value]) => (
            <View key={name} style={styles.line}>
              <Text>{name}</Text>
              <Text color="muted" style={{ flexShrink: 1, textAlign: 'right' }}>{value}</Text>
            </View>
          ))}
        </Card>
        {old && !old.draft && (unitsOf(library, old.id).length || live ? (
          !old.archived && <Button label={t('archive')} icon="archivebox.fill" kind="secondary" onPress={() => confirm(t('archiveSportTitle', { name: old.name }), t('archiveSportBody'), t('archive'), () => leave(() => patchSport(old.id, { archived: true })))} />
        ) : (
          <Button label={t('deleteSport')} kind="danger" onPress={() => confirm(t('deleteSportTitle', { name: old.name }), '', t('deleteSport'), () => {
            if (left.current) return;
            left.current = true;
            haptic.warning();
            deleteSport(old.id);
            void syncNow();
            router.dismissTo('/');
          }, true)} />
        ))}
      </FormPage>
    </>
  );
}

const Part = ({ title, hint, strong, children }: { title: string; hint?: string; strong?: boolean; children: React.ReactNode }) => (
  <View style={{ gap: space.s }}>
    <Text variant="label" color="muted" accessibilityRole="header">{title}</Text>
    {children}
    {hint && <Text variant="small" color={strong ? 'warn' : 'muted'}>{hint}</Text>}
  </View>
);

function IconChoice({ icon, on, onPress }: { icon: SportIcon; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Tap
      onPress={() => { haptic.tap(); onPress(); }} accessibilityLabel={t(SPORT_ICON_NAME[icon])} accessibilityState={{ selected: on }}
      style={[styles.icon, { backgroundColor: on ? c.accent : c.field, borderColor: on ? c.text : 'transparent' }]}>
      <Icon name={SPORT_ICONS[icon]} size={22} color={on ? 'onAccent' : 'muted'} />
    </Tap>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: space.m },
  icon: { width: TOUCH + 8, height: TOUCH + 8, borderRadius: radius.field, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
