import { useMemo } from 'react';

import { dayKey } from '../core/ease';
import { dayNotice } from '../core/supplements';
import type { Tab } from '../core/tabs';
import { t } from '../lib/i18n';
import { fullLibrary, langOf, supplementsReady, useApp } from '../state/store';
import type { TabMark } from '../ui/TabBar';
import { useToday } from '../ui/useToday';

/** Was an der Leiste steht: die heute noch offenen Supplements, sonst ein knapper Vorrat. */
export function useTabMarks(): Partial<Record<Tab, TabMark | null>> {
  const library = useApp(fullLibrary);
  const ready = useApp(supplementsReady);
  const lang = useApp(langOf);
  const today = dayKey(useToday().getTime());
  const { open, low } = useMemo(() => (ready ? dayNotice(library, today) : { open: 0, low: false }), [ready, library, today]);
  return useMemo(() => ({
    nutrition: open || low
      ? { count: open, spoken: [open === 1 ? t('supplementOpen') : open > 1 && t('supplementsOpen', { n: open }), low && t('stockRunsLow')].filter(Boolean).join(', ') }
      : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t() liest die Sprache selbst
  }), [open, low, lang]);
}
