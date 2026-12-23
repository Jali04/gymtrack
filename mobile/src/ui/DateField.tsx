import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform } from 'react-native';

import { dayKey, dayTime } from '../core/ease';
import { locale } from '../lib/i18n';
import { Tap, Text } from './kit';
import { space, TOUCH, useColors } from './theme';

/** Tag auswählen mit dem Kalender des Handys. Tage stehen als 2026-12-23. */
export function DateField({ value, onChange, min, max, label }: { value: string; onChange: (day: string) => void; min?: string; max?: string; label: string }) {
  const c = useColors();
  const picker = {
    value: new Date(dayTime(value)),
    minimumDate: min ? new Date(dayTime(min)) : undefined,
    maximumDate: max ? new Date(dayTime(max)) : undefined,
    onValueChange: (_event: unknown, date: Date) => onChange(dayKey(date.getTime())),
  };
  if (Platform.OS === 'ios') {
    return <DateTimePicker {...picker} mode="date" display="compact" locale={locale()} accentColor={c.accentText} accessibilityLabel={label} />;
  }
  const text = new Date(dayTime(value)).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
  // Die Browser-Vorschau hat keinen Kalender, dort lässt sich der Tag nur ansehen.
  const open = Platform.OS === 'android' ? () => DateTimePickerAndroid.open({ ...picker, mode: 'date' }) : undefined;
  return (
    <Tap onPress={open} accessibilityLabel={`${label}: ${text}`} style={{ minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.s }}>
      <Text color="accentText">{text}</Text>
    </Tap>
  );
}
