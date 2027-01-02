import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dayKey } from '../../core/ease';
import { mealPlanOf } from '../../core/nutrition';
import { LoadingCard } from '../../features/LoadingCard';
import { GoalCard } from '../../features/GoalCard';
import { ProteinWeekCard } from '../../features/ProteinWeekCard';
import { MealDay } from '../../features/MealDay';
import { SupplementDay } from '../../features/SupplementDay';
import { Toast, type Message, type ShowMessage } from '../../features/Toast';
import { t } from '../../lib/i18n';
import { fullLibrary, mealPlansReady, nutritionReady, showsProteinWeek, supplementsReady, useApp } from '../../state/store';
import { DayBar } from '../../ui/DayBar';
import { Group, Row } from '../../ui/kit';
import { Screen } from '../../ui/Screen';
import { useToday } from '../../ui/useToday';

/** Meldung mit „Rückgängig“ und gewählter Tag gehören zum Konto und verschwinden beim Wechsel. */
export default function NutritionScreen() {
  return <Nutrition key={useApp((s) => s.scope)} />;
}

function Nutrition() {
  const insets = useSafeAreaInsets();
  const foodReady = useApp(nutritionReady);
  const pillsReady = useApp(supplementsReady);
  const plan = useApp((s) => mealPlanOf(fullLibrary(s)));
  const planReady = useApp(mealPlansReady);
  const week = useApp(showsProteinWeek);
  const now = useToday();
  const today = dayKey(now.getTime());
  // Ohne Auswahl geht die Seite um Mitternacht von selbst weiter.
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked ?? today;
  const [message, setMessage] = useState<Message | null>(null);
  const hide = useCallback(() => setMessage(null), []);
  const show: ShowMessage = (text, action) => setMessage({ id: Date.now(), text, action });

  const go = (next: string) => {
    hide();
    setPicked(next === today ? null : next);
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen title={t('tabNutrition')}>
        {foodReady || pillsReady ? (
          <>
            <DayBar day={day} now={now} onChange={go} />
            {/* Eine Kontokopie aus einer älteren Fassung kennt noch keine Mahlzeiten, bis der nächste Abgleich sie holt. */}
            {foodReady ? (
              <>
                <GoalCard day={day} />
                {week && <ProteinWeekCard day={day} today={today} onPick={go} show={show} />}
                <MealDay day={day} isToday={day === today} show={show} />
              </>
            ) : <LoadingCard />}
            {pillsReady && <SupplementDay key={day} day={day} isToday={day === today} show={show} />}
            {planReady && (
              <Group>
                <Row
                  first
                  icon="doc.text.fill"
                  title={t('mealPlan')}
                  detail={plan ? plan.name : t('mealPlanEmpty')}
                  onPress={() => router.push(plan ? '/nutrition/plan' : '/nutrition/plan-edit')}
                />
              </Group>
            )}
          </>
        ) : <LoadingCard />}
      </Screen>
      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top, left: 0, right: 0 }}>
        <Toast message={message} onDone={hide} />
      </View>
    </View>
  );
}
