import { MEALS, type Meal } from '../core/nutrition';
import { t } from '../lib/i18n';
import { Segments } from '../ui/Segments';
import { MEAL_NAME } from './food';

export const MealPicker = ({ value, onChange }: { value: Meal; onChange: (meal: Meal) => void }) => (
  <Segments label={t('meal')} value={value} onChange={onChange} options={MEALS.map((m) => [m, t(MEAL_NAME[m])] as const)} />
);
