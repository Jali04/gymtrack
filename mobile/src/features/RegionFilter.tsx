import { useMemo, useState } from 'react';
import { ScrollView } from 'react-native';

import type { Area } from '../core/exercises';
import { regionsIn, type Region } from '../core/regions';
import type { Exercise, Library } from '../core/types';
import { t } from '../lib/i18n';
import { Chip } from '../ui/Chip';
import { space } from '../ui/theme';
import { muscleName } from './exercise-text';

/** Filter nach Körperregion. Eine Region ohne Übungen im gewählten Bereich filtert nicht. */
export function useRegion(library: Library, area: Area, archived = false) {
  const [picked, setPicked] = useState<Region | null>(null);
  const { of, options } = useMemo(() => regionsIn(library, area, archived), [library, area, archived]);
  const region = options.some((r) => r.id === picked) ? picked : null;
  return {
    region,
    setRegion: setPicked,
    inRegion: (ex: Exercise) => !region || of.get(ex.id) === region,
    /** Eine Zeile zum Wischen, noch ein Tipp nimmt die Auswahl zurück */
    filter: options.length > 1 && (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        accessibilityLabel={t('regionFilter')}
        style={{ flexGrow: 0, flexShrink: 0, marginBottom: space.s }}
        contentContainerStyle={{ gap: space.s, paddingHorizontal: space.l }}>
        {options.map((r) => (
          <Chip key={r.id} label={muscleName(r)} mark="✓" on={r.id === region} onPress={() => setPicked(r.id === region ? null : r.id)} />
        ))}
      </ScrollView>
    ),
  };
}
