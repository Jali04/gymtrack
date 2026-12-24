import { View } from 'react-native';

import { Icon, Tap, Text } from './kit';
import { space, TOUCH, useColors } from './theme';

/** Ankreuzfeld mit Text */
export function Check({ checked, onChange, text }: { checked: boolean; onChange: (v: boolean) => void; text: string }) {
  const c = useColors();
  return (
    <Tap
      onPress={() => onChange(!checked)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={text}
      style={{ flexDirection: 'row', gap: space.m, minHeight: TOUCH }}>
      <View
        style={[
          { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
          checked ? { backgroundColor: c.accent } : { borderWidth: 2, borderColor: c.muted },
        ]}>
        {checked && <Icon name="checkmark" size={14} color="onAccent" />}
      </View>
      <Text style={{ flex: 1 }}>{text}</Text>
    </Tap>
  );
}
