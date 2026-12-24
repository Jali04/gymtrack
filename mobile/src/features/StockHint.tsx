import { servings } from '../core/supplements';
import { t } from '../lib/i18n';
import { langOf, useApp } from '../state/store';
import { Text } from '../ui/kit';
import { amountText, isTiny, unitText } from './supplement';

/** Rechnet beim Eintippen mit, damit ein Vorrat in der falschen Einheit gleich auffällt. */
export function StockHint({ rest, dose, unit }: { rest: number | null; dose: number | null; unit: string | null }) {
  const lang = useApp(langOf);
  if (!dose) return <Text variant="small" color="muted">{t('stockNeedsAmount')}</Text>;
  const n = rest ? servings(rest, dose) : null;
  const amount = amountText(dose, unit, lang);
  return (
    <>
      {n != null && <Text variant="small">{n === 1 ? t('stockForOne', { amount }) : t('stockFor', { n, amount })}</Text>}
      {unit && isTiny(unit) && <Text variant="small" color="muted">{t('stockTotal', { unit: unitText(unit) })}</Text>}
    </>
  );
}
