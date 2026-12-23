import { router } from 'expo-router';

import { t } from '../lib/i18n';
import { Tap, Text } from './kit';
import { space, TOUCH } from './theme';

/** Ein Blatt hat auf dem iPhone von selbst keinen Knopf zum Schließen. */
export const CancelButton = () => (
  <Tap onPress={() => router.back()} style={{ minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.s }}>
    <Text color="accentText">{t('cancel')}</Text>
  </Tap>
);
