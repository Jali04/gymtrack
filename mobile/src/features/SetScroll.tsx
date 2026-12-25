// Liste mit Satz-Zeilen: Das offene Feld und neu hinzugefügte Übungen bleiben im Bild.
import { useCallback, useEffect, useRef, type ComponentRef, type PropsWithChildren } from 'react';
import { ScrollView, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { space } from '../ui/theme';
import { useKeyboardHeight } from '../ui/useKeyboardHeight';
import { inputRegistry, type Measurable } from './input-registry';
import { RevealContext, ScrollContext } from './SetRow';

/** `count`: Anzahl der Übungen */
export function SetScroll({ count, children }: PropsWithChildren<{ count: number }>) {
  const insets = useSafeAreaInsets();
  // Nach dem Hinzufügen zur neuen Übung rollen.
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const area = useRef<ComponentRef<typeof View>>(null);
  const offset = useRef(0);
  const size = useRef({ content: 0, visible: 0 });
  const reduceMotion = useReducedMotion();
  const reveal = useCallback((view: Measurable) => {
    view.measureInWindow((_x, y, _w, height) =>
      area.current?.measureInWindow((_ax, top, _aw, visible) => {
        const hidden = y + height + space.m - (top + visible);
        if (hidden > 0) scroll.current?.scrollTo({ y: offset.current + hidden, animated: !reduceMotion });
      }),
    );
  }, [reduceMotion]);
  const scrollBy = useCallback((by: number) => {
    if (!by) return;
    // Gleich merken: Wer schnell zweimal tippt, ist sonst schneller als die Meldung vom Scrollen.
    // Am Ende der Liste rollt nichts weiter, dann kommt auch keine Meldung.
    offset.current = Math.max(0, Math.min(offset.current + by, size.current.content - size.current.visible));
    scroll.current?.scrollTo({ y: offset.current, animated: false });
  }, []);
  // Die Tastatur macht die Liste kürzer: das offene Feld soll sichtbar bleiben.
  const keyboard = useKeyboardHeight();
  useEffect(() => {
    if (keyboard == null) return;
    const timer = setTimeout(() => inputRegistry.withOpen(reveal), 50);
    return () => clearTimeout(timer);
  }, [keyboard, reveal]);
  const before = useRef(count);
  useEffect(() => {
    const added = count > before.current && before.current > 0;
    before.current = count;
    if (!added) return;
    const timer = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 350);
    return () => clearTimeout(timer);
  }, [count]);

  return (
    <RevealContext value={reveal}>
      <ScrollContext value={scrollBy}>
        <View ref={area} collapsable={false} style={{ flex: 1 }}>
          <ScrollView
            ref={scroll}
            onScroll={(e) => {
              offset.current = e.nativeEvent.contentOffset.y;
            }}
            onContentSizeChange={(_w, content) => {
            size.current.content = content;
          }}
          onLayout={(e) => {
            size.current.visible = e.nativeEvent.layout.height;
          }}
          scrollEventThrottle={32}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ padding: space.l, paddingBottom: insets.bottom + space.xl * 2, gap: space.l, flexGrow: 1 }}>
            {children}
          </ScrollView>
        </View>
      </ScrollContext>
    </RevealContext>
  );
}
