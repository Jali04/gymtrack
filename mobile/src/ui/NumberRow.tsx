import { useRef, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';

import { Row, Text } from './kit';
import { space, TOUCH, useColors } from './theme';

const MAX_SCALE = 1.6;

/** Zeile in einer Gruppe mit einem Zahlenfeld rechts. Ein Tipp irgendwo in die Zeile öffnet das Feld. */
export function NumberRow({ title, unit, spoken = title, value, onChange, onBlur, first, autoFocus, placeholder = '–', maxLength = 6, whole = false, spokenUnit = unit, fieldWidth = 96 }: {
  title: string; unit: string; spoken?: string; value: string; onChange: (text: string) => void; onBlur?: () => void; first?: boolean; autoFocus?: boolean;
  placeholder?: string; maxLength?: number; spokenUnit?: string;
  /** Nur ganze Zahlen, dann ohne Kommataste. */
  whole?: boolean;
  /** Schmaler, wo nur wenige Ziffern hineinpassen und der Name Platz braucht */
  fieldWidth?: number;
}) {
  const c = useColors();
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const width = fieldWidth * Math.min(useWindowDimensions().fontScale, MAX_SCALE);
  return (
    // Für VoiceOver zählt nur das Feld selbst, es nennt auch den Namen.
    <Pressable accessible={false} onPress={() => field.current?.focus()}>
      <Row
        first={first}
        title={title}
        right={
          <View style={styles.right}>
            <TextInput
              ref={field}
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              placeholder={placeholder}
              placeholderTextColor={c.muted}
              accessibilityLabel={`${spoken}, ${spokenUnit}`}
              keyboardType={whole ? 'number-pad' : 'decimal-pad'}
              autoFocus={autoFocus}
              selectTextOnFocus
              maxLength={maxLength}
              maxFontSizeMultiplier={MAX_SCALE}
              style={[styles.input, { width, color: c.text }]}
            />
            <Text color="muted" style={{ minWidth: 34 }}>{unit}</Text>
          </View>
        }
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  right: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  input: { minHeight: TOUCH, fontSize: 17, fontWeight: '600', textAlign: 'right', padding: 0 },
});
