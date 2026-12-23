import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dayKey } from '../../core/ease';
import { LoadingCard } from '../../features/LoadingCard';
import { SupplementDay } from '../../features/SupplementDay';
import { Toast, type Message } from '../../features/Toast';
import { t } from '../../lib/i18n';
import { fullLibrary, supplementsReady, useApp } from '../../state/store';
import { DayBar } from '../../ui/DayBar';
import { DevBadge } from '../../ui/DevBadge';
import { Screen } from '../../ui/Screen';
import { useToday } from '../../ui/useToday';

export default function NutritionScreen() {
  const insets = useSafeAreaInsets();
  const ready = useApp(supplementsReady);
  const some = useApp((s) => !!fullLibrary(s).supplements?.length);
  const now = useToday();
  const today = dayKey(now.getTime());
  // Ohne Auswahl geht die Seite um Mitternacht von selbst weiter.
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked ?? today;
  const [message, setMessage] = useState<Message | null>(null);
  const hide = useCallback(() => setMessage(null), []);

  return (
    <View style={{ flex: 1 }}>
      <Screen title={t('tabNutrition')} right={<DevBadge />}>
        {ready ? (
          <>
            {some && (
              <DayBar
                day={day}
                now={now}
                onChange={(next) => {
                  hide();
                  setPicked(next === today ? null : next);
                }}
              />
            )}
            <SupplementDay key={day} day={day} isToday={day === today} show={(text, action) => setMessage({ id: Date.now(), text, action })} />
          </>
        ) : <LoadingCard />}
      </Screen>
      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top, left: 0, right: 0 }}>
        <Toast message={message} onDone={hide} />
      </View>
    </View>
  );
}
