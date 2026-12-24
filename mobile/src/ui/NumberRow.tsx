import { StyleSheet, TextInput, View } from 'react-native';

import { Row, Text } from './kit';
import { space, TOUCH, useColors } from './theme';

/** Zeile in einer Gruppe mit einem Zahlenfeld rechts */
export function NumberRow({ title, unit, spoken = title, value, onChange, first, autoFocus, placeholder, maxLength = 6 }: {
  title: string; unit: string; spoken?: string; value: string; onChange: (text: string) => void; first?: boolean; autoFocus?: boolean;
  placeholder?: string; maxLength?: number;
}) {
  const c = useColors();
  return (
    <Row
      first={first}
      title={title}
      right={
        <View style={styles.right}>
          <TextInput
            value={value}
            onChangeText={onChange}
            placeholder={placeholder}
            placeholderTextColor={c.muted}
            accessibilityLabel={`${spoken}, ${unit}`}
            keyboardType="decimal-pad"
            autoFocus={autoFocus}
            selectTextOnFocus
            maxLength={maxLength}
            maxFontSizeMultiplier={1.6}
            style={[styles.input, { color: c.text }]}
          />
          <Text color="muted" style={{ minWidth: 34 }}>{unit}</Text>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  right: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  input: { width: 96, minHeight: TOUCH, fontSize: 17, fontWeight: '600', textAlign: 'right', padding: 0 },
});
