import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import type { PropsWithChildren, ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, StyleSheet, Text as RNText, View,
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

// Dieselben Zeichen für Android und die Browser-Vorschau; auf dem iPhone sind es SF Symbols.
const MATERIAL = {
  'archivebox.fill': 'inventory_2',
  'arrow.down': 'arrow_downward',
  'arrow.up': 'arrow_upward',
  'arrow.counterclockwise': 'undo',
  'arrow.triangle.2.circlepath': 'sync',
  'barcode.viewfinder': 'barcode_scanner',
  'bed.double.fill': 'sick',
  'bell.slash.fill': 'notifications_off',
  calendar: 'calendar_month',
  'chart.line.uptrend.xyaxis': 'trending_up',
  checkmark: 'check',
  'circle.lefthalf.filled': 'contrast',
  'chevron.down': 'expand_more',
  'chevron.left': 'chevron_left',
  'chevron.right': 'chevron_right',
  'chevron.up': 'expand_less',
  'clock.arrow.circlepath': 'history',
  'doc.text.fill': 'description',
  'dumbbell.fill': 'fitness_center',
  ellipsis: 'more_horiz',
  'basketball.fill': 'sports_basketball',
  'figure.boxing': 'sports_mma',
  'figure.climbing': 'terrain',
  'figure.dance': 'nightlife',
  'figure.hiking': 'hiking',
  'figure.martial.arts': 'sports_martial_arts',
  'figure.mixed.cardio': 'sports',
  'figure.outdoor.cycle': 'directions_bike',
  'figure.pool.swim': 'pool',
  'figure.rower': 'rowing',
  'figure.skiing.downhill': 'downhill_skiing',
  'figure.yoga': 'self_improvement',
  soccerball: 'sports_soccer',
  'tennis.racket': 'sports_tennis',
  'volleyball.fill': 'sports_volleyball',
  sparkles: 'auto_awesome',
  'figure.core.training': 'exercise',
  'figure.flexibility': 'self_improvement',
  'figure.run': 'directions_run',
  'figure.walk': 'directions_walk',
  'figure.strengthtraining.functional': 'sports_gymnastics',
  'flame.fill': 'local_fire_department',
  'forward.end.fill': 'skip_next',
  'fork.knife': 'restaurant',
  'gearshape.fill': 'settings',
  globe: 'language',
  'heart.fill': 'favorite',
  'hand.raised.fill': 'back_hand',
  'icloud.slash': 'cloud_off',
  'info.circle.fill': 'info',
  'leaf.fill': 'eco',
  'lightbulb.fill': 'lightbulb',
  'keyboard.chevron.compact.down': 'keyboard_hide',
  link: 'link',
  'location.fill': 'my_location',
  'list.bullet': 'format_list_bulleted',
  'key.fill': 'key',
  'lock.fill': 'lock',
  'music.note': 'music_note',
  magnifyingglass: 'search',
  'moon.zzz.fill': 'bedtime',
  'pause.fill': 'pause',
  'person.crop.circle.fill': 'account_circle',
  'photo.on.rectangle': 'photo_library',
  pencil: 'edit',
  'pin.fill': 'keep',
  'pills.fill': 'pill',
  'play.fill': 'play_arrow',
  plus: 'add',
  'questionmark.circle.fill': 'help',
  'text.book.closed.fill': 'menu_book',
  'rectangle.portrait.and.arrow.right': 'logout',
  'scalemass.fill': 'scale',
  'speaker.wave.2.fill': 'volume_up',
  'square.and.arrow.down.fill': 'download',
  'square.and.arrow.up.fill': 'upload',
  tablecells: 'table',
  'stop.fill': 'stop',
  'sun.max.fill': 'sunny',
  'sunrise.fill': 'wb_twilight',
  'text.bubble.fill': 'chat',
  timer: 'timer',
  'trash.fill': 'delete',
  'trophy.fill': 'emoji_events',
  xmark: 'close',
} satisfies Partial<Record<SFSymbol, AndroidSymbol>>;

export type IconName = keyof typeof MATERIAL;

export function Icon({ name, size = 18, color = 'text' }: { name: IconName; size?: number; color?: Color }) {
  const c = useColors();
  return (
    // iOS gibt Symbolen eigene Namen. Sie stünden sonst im vorgelesenen Text der ganzen Zeile.
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SymbolView
        name={{ ios: name, android: MATERIAL[name], web: MATERIAL[name] }}
        size={size}
        tintColor={c[color]}
        weight="semibold"
        resizeMode="scaleAspectFit"
      />
    </View>
  );
}

/** Symbol auf einer kleinen Fläche, links in einer Zeile. Es schmückt nur, der Text daneben sagt alles. */
export function Badge({ icon, color = 'accentText' }: { icon: IconName; color?: Color }) {
  const c = useColors();
  return (
    <View style={[styles.badge, { backgroundColor: c.field }]}>
      <Icon name={icon} size={18} color={color} />
    </View>
  );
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
  label, accessibilityLabel = label, onPress, kind = 'primary', icon, busy, disabled, style, color: ink,
}: {
  label: string; accessibilityLabel?: string; onPress: () => void;
  /** `quiet`: reiner Text in Grau, wo daneben etwas Wichtigeres steht */
  kind?: 'primary' | 'secondary' | 'plain' | 'quiet' | 'danger';
  icon?: IconName; busy?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
  /** Schriftfarbe, wo die übliche nicht lesbar wäre */
  color?: Color;
}) {
  const c = useColors();
  const background = { primary: c.accent, secondary: c.field, plain: 'transparent', quiet: 'transparent', danger: 'transparent' }[kind];
  const color = ink ?? ({ primary: 'onAccent', secondary: 'text', plain: 'accentText', quiet: 'muted', danger: 'danger' } as const)[kind];
  return (
    <Tap
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityLabel={accessibilityLabel}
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
}: { icon: IconName; label: string; onPress: () => void; color?: Color; size?: number }) {
  return (
    <Tap onPress={onPress} accessibilityLabel={label} style={styles.iconButton}>
      <Icon name={icon} size={size} color={color} />
    </Tap>
  );
}

/** Mit `accessibilityLabel` liest VoiceOver die Karte als ein Stück vor. */
export function Card({ children, style, accessibilityLabel }: PropsWithChildren<{ style?: StyleProp<ViewStyle>; accessibilityLabel?: string }>) {
  const c = useColors();
  return <View accessible={!!accessibilityLabel || undefined} accessibilityLabel={accessibilityLabel} style={[styles.card, { backgroundColor: c.card }, style]}>{children}</View>;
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
  title, detail, detailIcon, icon, tint, onPress, right, first, danger, selected, expanded, quiet, disabled,
}: {
  title: string; detail?: string; icon?: IconName;
  /** Kleines Zeichen vor der zweiten Zeile, die dann hervorsticht */
  detailIcon?: IconName;
  onPress?: () => void; right?: ReactNode; first?: boolean;
  danger?: boolean; tint?: Color; selected?: boolean; expanded?: boolean;
  /** Symbol in Grau, wo Limette schon etwas anderes heißt */
  quiet?: boolean;
  disabled?: boolean;
}) {
  const c = useColors();
  const content = (
    <>
      {icon && <Badge icon={icon} color={tint ?? (danger ? 'danger' : quiet ? 'muted' : 'accentText')} />}
      <View style={{ flex: 1, gap: 2 }}>
        <Text color={danger ? 'danger' : 'text'}>{title}</Text>
        {detail ? (detailIcon ? (
          <View style={styles.detail}>
            <Icon name={detailIcon} size={12} color="accentText" />
            <Text variant="small" color="accentText" style={{ flexShrink: 1 }}>{detail}</Text>
          </View>
        ) : <Text variant="small" color="muted">{detail}</Text>) : null}
      </View>
      {right ?? (onPress && !danger ? <Icon name="chevron.right" size={14} color="muted" /> : null)}
    </>
  );
  const style = [styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }];
  return onPress ? <Tap onPress={onPress} disabled={disabled} accessibilityState={selected == null && expanded == null && !disabled ? undefined : { selected, expanded, disabled }} style={style}>{content}</Tap> : <View accessible={right == null} style={style}>{content}</View>;
}

export function Empty({ icon, title, body }: { icon?: IconName; title: string; body?: string }) {
  const c = useColors();
  return (
    <View style={styles.empty}>
      {icon && <View style={[styles.emptyIcon, { backgroundColor: c.field }]}><Icon name={icon} size={34} color="accentText" /></View>}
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
  detail: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  badge: { width: 34, height: 34, borderRadius: radius.field, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  emptyIcon: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', marginBottom: space.s },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.s },
});
