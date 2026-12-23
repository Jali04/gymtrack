import { useMemo } from 'react';
import { FlatList } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { recordEvents } from '../../core/progress';
import { RecordRow } from '../../features/RecordRow';
import { fullLibrary, useApp } from '../../state/store';
import { space, useColors } from '../../ui/theme';

/** Alle Verbesserungen, neueste zuerst */
export default function Records() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const library = useApp(fullLibrary);
  const records = useMemo(() => recordEvents(library), [library]);
  return (
    <FlatList
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }}
      data={records}
      keyExtractor={(r) => `${r.workoutId}-${r.exId}`}
      renderItem={({ item, index }) => <RecordRow library={library} record={item} first={index === 0} />}
    />
  );
}
