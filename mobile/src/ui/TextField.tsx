import type { ComponentRef, Ref } from 'react';
import { TextInput, type TextInputProps } from 'react-native';

import { radius, space, useColors } from './theme';

/** Einzeiliges Textfeld auf dem Seitenhintergrund. `label` steht darin und wird vorgelesen. */
export function TextField({ label, ref, ...rest }: Omit<TextInputProps, 'style' | 'placeholder'> & { label: string; ref?: Ref<ComponentRef<typeof TextInput>> }) {
  const c = useColors();
  return (
    <TextInput
      ref={ref}
      placeholder={label}
      accessibilityLabel={label}
      placeholderTextColor={c.muted}
      maxFontSizeMultiplier={1.6}
      style={{ minHeight: 52, borderRadius: radius.card, borderCurve: 'continuous', paddingHorizontal: space.l, fontSize: 17, backgroundColor: c.card, color: c.text }}
      {...rest}
    />
  );
}

type Props = Omit<Parameters<typeof TextField>[0], 'secureTextEntry'>;
export const EmailField = (props: Props) => (
  <TextField autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" autoComplete="email" {...props} />
);
/** `fresh`: ein neues Passwort, das iOS vorschlagen und sichern darf */
export const PasswordField = ({ fresh, ...props }: Props & { fresh?: boolean }) => (
  <TextField secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType={fresh ? 'newPassword' : 'password'} autoComplete={fresh ? 'new-password' : 'current-password'} {...props} />
);
