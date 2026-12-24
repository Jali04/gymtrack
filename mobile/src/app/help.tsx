import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { t, type TextKey } from '../lib/i18n';
import { Group, Icon, Row, Text } from '../ui/kit';
import { space } from '../ui/theme';

const TOPICS: [TextKey, TextKey][] = [
  ['helpSets', 'helpSetsBody'],
  ['helpLeft', 'helpLeftBody'],
  ['helpTemplates', 'helpTemplatesBody'],
  ['helpAbsence', 'helpAbsenceBody'],
  ['helpRecords', 'helpRecordsBody'],
  ['helpPhone', 'helpPhoneBody'],
];

export default function Help() {
  const [open, setOpen] = useState<TextKey | null>(null);
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.l, gap: space.l }}>
      <Group>
        {TOPICS.map(([title, body], i) => (
          <View key={title}>
            <Row
              first={i === 0}
              title={t(title)}
              expanded={open === title}
              onPress={() => setOpen(open === title ? null : title)}
              right={<Icon name={open === title ? 'chevron.up' : 'chevron.down'} size={14} color="muted" />}
            />
            {open === title && <Text color="muted" style={{ paddingHorizontal: space.l, paddingBottom: space.l }}>{t(body)}</Text>}
          </View>
        ))}
      </Group>
    </ScrollView>
  );
}
