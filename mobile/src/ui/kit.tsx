import { SymbolView, type SFSymbol } from 'expo-symbols';
import type { PropsWithChildren, ReactNode } from 'react';
import {
  ActivityIndicator, Platform, Pressable, StyleSheet, Text as RNText, View,
  type PressableProps, type StyleProp, type TextProps, type TextStyle, type ViewStyle,
} from 'react-native';

import { radius, space, TOUCH, useColors, type Theme } from './theme';

const VARIANTS = {
  hero: { fontSize: 34, fontWeight: '800', letterSpacing: -0.5 },
  title: { fontSize: 22, fontWeight: '700', letterSpacing: -0.3 },
  headline: { fontSize: 17, fontWeight: '600' },
  body: { fontSize: 17 },
  small: { fontSize: 14 },
  label: { fontSize: 13, fontWeight: '600' },
} satisfies Record<string, TextStyle>;

type Color = keyof Theme;

export function Text({
  variant = 'body', color = 'text', style, ...props
}: TextProps & { variant?: keyof typeof VARIANTS; color?: Color }) {
  const c = useColors();
  return <RNText maxFontSizeMultiplier={1.6} {...props} style={[VARIANTS[variant], { color: c[color] }, style]} />;
}

// Zeichen für Android und die Browser-Vorschau; auf dem iPhone sind es SF Symbols.
const FALLBACK: Partial<Record<SFSymbol, string>> = {
  checkmark: '✓', plus: '+', xmark: '✕', ellipsis: '⋯', 'chevron.right': '›', timer: '◷', 'trophy.fill': '★',
  'arrow.counterclockwise': '↺', 'icloud.slash': '☁', 'play.fill': '▶', 'stop.fill': '■', 'forward.end.fill': '⏭︎', 'chevron.down': '⌄', 'chevron.up': '⌃', 'trash.fill': '✕',
};

export function Icon({ name, size = 18, color = 'text' }: { name: SFSymbol; size?: number; color?: Color }) {
  const c = useColors();
  if (Platform.OS === 'ios') {
    return <SymbolView name={name} size={size} tintColor={c[color]} weight="semibold" resizeMode="scaleAspectFit" />;
  }
  return <RNText style={{ fontSize: size, lineHeight: size * 1.25, color: c[color], fontWeight: '700' }}>{FALLBACK[name] ?? '•'}</RNText>;
}

/** Fläche zum Antippen mit weichem Druckgefühl. */
export function Tap({
  style, children, ...props
}: Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      {...props}
      style={({ pressed }) => [style, pressed && styles.pressed, props.disabled && styles.disabled]}>
      {children}
    </Pressable>
  );
}

export function Button({
  label, onPress, kind = 'primary', icon, busy, disabled, style,
}: {
  label: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'plain' | 'danger';
  icon?: SFSymbol; busy?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const background = { primary: c.accent, secondary: c.field, plain: 'transparent', danger: 'transparent' }[kind];
  const color = ({ primary: 'onAccent', secondary: 'text', plain: 'accentText', danger: 'danger' } as const)[kind];
  return (
    <Tap
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityLabel={label}
      accessibilityState={{ busy: !!busy, disabled: !!(disabled || busy) }}
      style={[styles.button, { backgroundColor: background }, style]}>
      {busy ? <ActivityIndicator color={c[color]} /> : (
        <>
          {icon && <Icon name={icon} size={17} color={color} />}
          <Text variant="headline" color={color}>{label}</Text>
        </>
      )}
    </Tap>
  );
}

export function IconButton({
  icon, label, onPress, color = 'muted', size = 18,
}: { icon: SFSymbol; label: string; onPress: () => void; color?: Color; size?: number }) {
  return (
    <Tap onPress={onPress} accessibilityLabel={label} style={styles.iconButton}>
      <Icon name={icon} size={size} color={color} />
    </Tap>
  );
}

export function Card({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const c = useColors();
  return <View style={[styles.card, { backgroundColor: c.card }, style]}>{children}</View>;
}

/** Gruppe von Zeilen mit Trennlinien, wie in den iOS-Einstellungen. */
export function Group({ title, right, children }: PropsWithChildren<{ title?: string; right?: ReactNode }>) {
  return (
    <View style={{ gap: space.s }}>
      {title && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text variant="label" color="muted" accessibilityRole="header" style={{ marginLeft: space.l }}>{title}</Text>
          {right}
        </View>
      )}
      <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>{children}</Card>
    </View>
  );
}

export function Row({
  title, detail, onPress, right, first, danger, selected,
}: {
  selected?: boolean; title: string; detail?: string; onPress?: () => void; right?: ReactNode; first?: boolean; danger?: boolean }) {
  const c = useColors();
  const content = (
    <>
      <View style={{ flex: 1, gap: 2 }}>
        <Text color={danger ? 'danger' : 'text'}>{title}</Text>
        {detail ? <Text variant="small" color="muted">{detail}</Text> : null}
      </View>
      {right ?? (onPress && !danger ? <Icon name="chevron.right" size={14} color="muted" /> : null)}
    </>
  );
  const style = [styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }];
  return onPress ? <Tap onPress={onPress} accessibilityState={selected == null ? undefined : { selected }} style={style}>{content}</Tap> : <View accessible={right == null} style={style}>{content}</View>;
}

export function Empty({ title, body }: { title: string; body?: string }) {
  return (
    <View style={styles.empty}>
      <Text variant="title" style={{ textAlign: 'center' }}>{title}</Text>
      {body && <Text color="muted" style={{ textAlign: 'center' }}>{body}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6, transform: [{ scale: 0.985 }] },
  disabled: { opacity: 0.45 },
  button: {
    minHeight: 50, borderRadius: radius.button, borderCurve: 'continuous', paddingHorizontal: space.l,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s,
  },
  iconButton: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: radius.card, borderCurve: 'continuous', padding: space.l, gap: space.m },
  row: {
    minHeight: 52, paddingHorizontal: space.l, paddingVertical: space.m,
    flexDirection: 'row', alignItems: 'center', gap: space.m,
  },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.s },
});
