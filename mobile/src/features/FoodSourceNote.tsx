import { Linking } from 'react-native';

import { t, type TextKey } from '../lib/i18n';
import { OPEN_FOOD_URL } from '../lib/open-food';
import { Tap, Text } from '../ui/kit';
import { space, TOUCH } from '../ui/theme';

/** Woher die Werte kommen. Die Lizenz (ODbL) verlangt den Hinweis samt Link. */
export const FoodSourceNote = ({ text }: { text: TextKey }) => (
  <Tap accessibilityRole="link" onPress={() => void Linking.openURL(OPEN_FOOD_URL)} style={{ minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.l }}>
    <Text variant="small" color="muted">{t(text)}</Text>
  </Tap>
);
