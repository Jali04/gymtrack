import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fold, inArea, templateDomain, type Area } from '../../core/exercises';
import { groupTemplates, lastTrained, trainingTemplates } from '../../core/template-order';
import type { Template } from '../../core/types';
import { shortDate } from '../../features/progress';
import { editTemplate } from '../../features/template-menu';
import { TemplateRow } from '../../features/TemplateRow';
import { t } from '../../lib/i18n';
import { GUEST } from '../../state/storage';
import { fullLibrary, isReady, useApp } from '../../state/store';
import { AreaFilter } from '../../ui/AreaFilter';
import { Button, Empty, Group, Icon, IconButton, Row, Text } from '../../ui/kit';
import { SearchField } from '../../ui/SearchField';
import { space, useColors } from '../../ui/theme';
import { useToday } from '../../ui/useToday';

/** Ab so vielen Vorlagen gibt es ein Suchfeld. */
const SEARCH_FROM = 10;

/** Alle Vorlagen: oben, was gerade zählt, alte eingeklappt darunter. */
export default function TemplateList() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const library = useApp(fullLibrary);
  const ready = useApp(isReady);
  const guest = useApp((s) => s.scope === GUEST);
  const running = useApp((s) => s.current != null);
  const now = useToday().getTime();
  const [query, setQuery] = useState('');
  const [chosen, setArea] = useState<Area>('all');
  const [showOld, setShowOld] = useState(false);

  const all = trainingTemplates(library);
  const domains = new Map(all.map((x) => [x.id, templateDomain(library, x)]));
  // Suche und Filter gibt es nur, wenn sie etwas nützen. Danach dürfen sie nichts mehr verstecken.
  const searchable = all.length >= SEARCH_FROM;
  const filters = new Set(domains.values()).size > 1;
  const area = filters ? chosen : 'all';
  const wanted = searchable ? fold(query.trim()) : '';
  const fits = (x: Template) => inArea(domains.get(x.id)!, area) && fold(x.name).includes(wanted);

  const groups = groupTemplates(library, now);
  const [program, recent, old] = [groups.program, groups.recent, groups.old].map((x) => x.filter(fits));
  const last = lastTrained(library);
  // Wer sucht oder filtert, soll auch alte finden.
  const narrowed = !!wanted || area !== 'all';
  const open = showOld || narrowed;
  const create = () => {
    // Sonst fehlt die neue Vorlage danach in der gefilterten Liste.
    setArea('all');
    setQuery('');
    editTemplate();
  };
  const rows = (templates: Template[], after = false) => templates.map((x, i) => {
    const at = last.get(x.id);
    return <TemplateRow key={x.id} library={library} template={x} first={!after && i === 0} startable={!running} detail={at ? t('lastUsed', { date: shortDate(at) }) : undefined} />;
  });

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ headerRight: () => (ready ? <IconButton icon="plus" label={t('newTemplate')} color="accentText" onPress={create} /> : null) }} />
      {searchable && <SearchField value={query} onChange={setQuery} label={t('searchTemplate')} />}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ flexGrow: 1, padding: space.l, paddingTop: searchable ? 0 : space.l, paddingBottom: insets.bottom + space.xl, gap: space.l }}>
        {filters && <AreaFilter value={area} onChange={setArea} />}
        {running && <Button label={t('resume')} accessibilityLabel={t('resumeWorkout')} icon="play.fill" onPress={() => router.push('/workout')} />}
        {program.length > 0 && <Group title={t('inActiveProgram')}>{rows(program)}</Group>}
        {recent.length > 0 && <Group title={program.length || old.length ? t('recentlyUsed') : undefined}>{rows(recent)}</Group>}
        {old.length > 0 && (
          <Group>
            <Row
              first
              icon="clock.arrow.circlepath"
              quiet
              title={t('longUnused', { n: old.length })}
              expanded={open}
              onPress={narrowed ? undefined : () => setShowOld(!showOld)}
              right={narrowed ? <View /> : <Icon name={open ? 'chevron.up' : 'chevron.down'} size={14} color="muted" />}
            />
            {open && rows(old, true)}
          </Group>
        )}
        {narrowed && !program.length && !recent.length && !old.length && (
          <View style={{ gap: space.m }}>
            <Text color="muted">{t('noTemplateMatch')}</Text>
            <Button label={t('showAll')} kind="secondary" onPress={() => { setArea('all'); setQuery(''); }} />
          </View>
        )}
        {!all.length && (
          <>
            <Empty icon="dumbbell.fill" title={t('noTemplatesTitle')} body={t(guest ? 'noTemplates' : 'noTemplatesAccount')} />
            {ready && <Button label={t('newTemplate')} icon="plus" onPress={create} />}
          </>
        )}
      </ScrollView>
    </View>
  );
}
