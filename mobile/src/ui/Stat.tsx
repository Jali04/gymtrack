import { Card, Text } from './kit';
import { space } from './theme';

/** Große Zahl mit Beschriftung, mehrere davon nebeneinander */
export function Stat({ value, label }: { value: string; label: string }) {
  return (
    <Card accessibilityLabel={`${label}: ${value}`} style={{ flexGrow: 1, flexBasis: '26%', alignItems: 'center', gap: space.xs, paddingHorizontal: space.s }}>
      <Text variant="title" numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text variant="small" color="muted" style={{ textAlign: 'center' }}>{label}</Text>
    </Card>
  );
}
