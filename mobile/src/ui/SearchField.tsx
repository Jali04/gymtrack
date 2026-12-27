import { StyleSheet, TextInput } from 'react-native';

import { radius, space, useColors } from './theme';

export function SearchField({ value, onChange, label }: { value: string; onChange: (text: string) => void; label: string }) {
  const c = useColors();
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={label}
      accessibilityLabel={label}
      placeholderTextColor={c.muted}
      autoCorrect={false}
      clearButtonMode="while-editing"
      returnKeyType="search"
      style={[styles.search, { backgroundColor: c.field, color: c.text }]}
    />
  );
}

const styles = StyleSheet.create({
  search: { height: 46, flexShrink: 0, margin: space.l, marginTop: space.s, borderRadius: radius.field, borderCurve: 'continuous', paddingHorizontal: space.l, fontSize: 17 },
});
