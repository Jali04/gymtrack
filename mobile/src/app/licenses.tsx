import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import licenses from '../core/licenses.json';
import { t } from '../lib/i18n';
import { Icon, Row, Text } from '../ui/kit';
import { radius, space, useColors } from '../ui/theme';

/** Fremde Pakete in der App. Die Liste schreibt scripts/licenses.mjs. */
export default function Licenses() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<string | null>(null);
  const last = licenses.packages.length - 1;
  return (
    <FlatList
      data={licenses.packages}
      keyExtractor={(p) => p.name}
      extraData={open}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: space.l, paddingBottom: space.l + insets.bottom }}
      ListHeaderComponent={<Text color="muted" style={{ paddingBottom: space.l }}>{t('licensesIntro')}</Text>}
      renderItem={({ item, index }) => {
        const expanded = open === item.name;
        return (
          <View
            style={[
              { backgroundColor: c.card, overflow: 'hidden' },
              index === 0 && { borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
              index === last && { borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
            ]}
          >
            <Row
              first={index === 0}
              title={item.name}
              detail={item.license}
              expanded={expanded}
              onPress={() => setOpen(expanded ? null : item.name)}
              right={<Icon name={expanded ? 'chevron.up' : 'chevron.down'} size={14} color="muted" />}
            />
            {expanded && (
              <Text selectable variant="small" color="muted" style={{ paddingHorizontal: space.l, paddingBottom: space.l }}>{licenses.texts[item.text]}</Text>
            )}
          </View>
        );
      }}
    />
  );
}
