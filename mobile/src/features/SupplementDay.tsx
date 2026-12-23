import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { dayPlan, intakesOf, stockOf, timeOf, TIMES, type DayItem } from '../core/supplements';
import type { Supplement } from '../core/types';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { syncSoon } from '../state/account';
import { fullLibrary, langOf, setTaken, useApp } from '../state/store';
import { Button, Card, Empty, Group, Icon, Row, Tap, Text } from '../ui/kit';
import { space, TOUCH, useColors } from '../ui/theme';
import { doseText, openRefill, openSupplement, setActive, shortageText, supplementMenu, TIME_ICON, TIME_NAME } from './supplement';
import type { ShowMessage } from './Toast';

/** Die Supplements eines Tages zum Abhaken, nach Tageszeit. */
export function SupplementDay({ day, isToday, show }: { day: string; isToday: boolean; show: ShowMessage }) {
  const library = useApp(fullLibrary);
  const { items, others } = useMemo(() => dayPlan(library, day), [library, day]);
  const [openOthers, setOpenOthers] = useState(false);

  const change = (ids: string[], taken: boolean) => {
    setTaken(ids, day, taken);
    syncSoon();
  };
  const toggle = (supplement: Supplement, taken: boolean) => {
    haptic.tap();
    const stock = stockOf(supplement, intakesOf(library, supplement.id));
    change([supplement.id], !taken);
    if (!taken && isToday && stock?.level === 'empty') show(t('stockEmptyAsk'), { label: t('refill'), onPress: () => openRefill(supplement.id) });
  };
  const takeAll = (ids: string[]) => {
    haptic.success();
    change(ids, true);
    show(t('takenAll', { n: ids.length }), { label: t('undo'), onPress: () => change(ids, false) });
  };
  const activate = ({ id, name }: Supplement, active: boolean) => {
    setActive(id, active);
    show(t(active ? 'resumedOne' : 'pausedOne', { name }), active ? undefined : { label: t('undo'), onPress: () => setActive(id, true) });
  };
  const row = ({ supplement, taken }: DayItem) => (
    <SupplementRow
      key={supplement.id}
      supplement={supplement}
      taken={taken}
      warn={isToday}
      onToggle={() => toggle(supplement, taken)}
      onMenu={() => supplementMenu(supplement, (active) => activate(supplement, active))}
    />
  );

  if (!library.supplements?.length) {
    return (
      <Card style={{ paddingVertical: space.xl }}>
        <Empty icon="pills.fill" title={t('noSupplements')} body={t('noSupplementsBody')} />
        <Button label={t('addSupplement')} icon="plus" onPress={() => openSupplement()} />
      </Card>
    );
  }
  const planned = items.filter((x) => x.due);
  const done = { n: planned.filter((x) => x.taken).length, of: planned.length };
  const groups = TIMES.map((time) => ({ time, list: items.filter((x) => timeOf(x.supplement) === time) })).filter((g) => g.list.length);
  return (
    <Group
      title={t('supplements')}
      right={planned.length > 0 && <Text variant="label" color="muted" accessibilityLabel={t('takenOfSpoken', done)} style={{ marginRight: space.l }}>{t('takenOf', done)}</Text>}>
      {groups.map(({ time, list }, i) => {
        const open = list.filter((x) => !x.taken).map((x) => x.supplement.id);
        return (
          <View key={time}>
            <TimeHeader first={i === 0} icon={TIME_ICON[time]} title={t(TIME_NAME[time])}>
              {open.length > 1 && (
                <Tap onPress={() => takeAll(open)} accessibilityLabel={t('takeAllSpoken', { what: t(TIME_NAME[time]) })} style={styles.all}>
                  <Icon name="checkmark" size={14} color="accentText" />
                  <Text variant="label" color="accentText">{t('takeAll')}</Text>
                </Tap>
              )}
            </TimeHeader>
            {list.map(row)}
          </View>
        );
      })}
      {!groups.length && <Row first title={t('nothingPlanned')} />}
      {others.length > 0 && (
        <Row
          expanded={openOthers}
          title={t('notPlanned', { n: others.length })}
          right={<Icon name={openOthers ? 'chevron.up' : 'chevron.down'} size={14} color="muted" />}
          onPress={() => setOpenOthers(!openOthers)}
        />
      )}
      {openOthers && others.map((supplement) => row({ supplement, due: false, taken: false }))}
      <Row title={t('manageSupplements')} onPress={() => router.push('/supplement/list')} />
    </Group>
  );
}

function TimeHeader({ first, icon, title, children }: { first: boolean; icon: Parameters<typeof Icon>[0]['name']; title: string; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={[styles.header, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
      <Icon name={icon} size={16} color="muted" />
      <Text variant="label" color="muted" accessibilityRole="header" style={{ flex: 1 }}>{title}</Text>
      {children}
    </View>
  );
}

function SupplementRow({ supplement, taken, warn, onToggle, onMenu }: {
  supplement: Supplement; taken: boolean; warn: boolean; onToggle: () => void; onMenu: () => void;
}) {
  const c = useColors();
  const lang = useApp(langOf);
  const library = useApp(fullLibrary);
  const shortage = warn ? shortageText(stockOf(supplement, intakesOf(library, supplement.id))) : '';
  const dose = doseText(supplement, lang);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Tap
        onPress={onToggle}
        onLongPress={onMenu}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: taken }}
        accessibilityLabel={[supplement.name, dose, shortage].filter(Boolean).join(', ')}
        accessibilityActions={[{ name: 'options', label: t('supplementOptions') }]}
        onAccessibilityAction={(e) => e.nativeEvent.actionName === 'options' && onMenu()}
        style={styles.row}>
        <View style={[styles.circle, { borderColor: taken ? c.accent : c.muted }, taken && { backgroundColor: c.accent }]}>
          {taken && <Icon name="checkmark" size={14} color="onAccent" />}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text>{supplement.name}</Text>
          {(dose || shortage) && (
            <Text variant="small" color="muted">
              {dose}
              {shortage && <Text variant="small" color="warn">{dose ? ` · ${shortage}` : shortage}</Text>}
            </Text>
          )}
        </View>
      </Tap>
      {!!shortage && (
        <Tap onPress={() => openRefill(supplement.id)} accessibilityLabel={`${t('refill')}: ${supplement.name}`} style={styles.all}>
          <Text variant="label" color="accentText">{t('refill')}</Text>
        </Tap>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.s, paddingLeft: space.l },
  all: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.l },
  row: { flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: space.m, paddingHorizontal: space.l, paddingVertical: space.s },
  circle: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
