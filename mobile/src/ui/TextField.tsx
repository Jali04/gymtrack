import type { ComponentRef, Ref } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';

import { Text } from './kit';
import { radius, space, useColors } from './theme';

/** Einzeiliges Textfeld auf dem Seitenhintergrund. `label` steht darüber, damit es beim Tippen nicht verschwindet. */
export function TextField({ label, ref, ...rest }: Omit<TextInputProps, 'style' | 'placeholder'> & { label: string; ref?: Ref<ComponentRef<typeof TextInput>> }) {
  const c = useColors();
  return (
    <View style={{ gap: space.s }}>
      {/* Vorgelesen wird sie am Feld. */}
      <Text variant="small" color="muted" accessibilityElementsHidden importantForAccessibility="no" style={{ marginLeft: space.l }}>{label}</Text>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        maxFontSizeMultiplier={1.6}
        style={{ minHeight: 52, borderRadius: radius.card, borderCurve: 'continuous', paddingHorizontal: space.l, fontSize: 17, backgroundColor: c.card, color: c.text }}
        {...rest}
      />
    </View>
  );
}

type Props = Omit<Parameters<typeof TextField>[0], 'secureTextEntry'>;
export const EmailField = (props: Props) => (
  <TextField autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" autoComplete="email" {...props} />
);
/** `fresh`: ein neues Passwort. Vorschlagen und sichern kann iOS es erst, wenn App und Webseite verknüpft sind (webcredentials). */
export const PasswordField = ({ fresh, ...props }: Props & { fresh?: boolean }) => (
  <TextField secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType={fresh ? 'newPassword' : 'password'} autoComplete={fresh ? 'new-password' : 'current-password'} {...props} />
);
