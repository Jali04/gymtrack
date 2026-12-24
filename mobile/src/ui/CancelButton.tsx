import { router } from 'expo-router';

import { t, type TextKey } from '../lib/i18n';
import { Tap, Text } from './kit';
import { space, TOUCH } from './theme';

const BackButton = ({ text }: { text: TextKey }) => (
  <Tap onPress={() => router.back()} style={{ minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.s }}>
    <Text color="accentText">{t(text)}</Text>
  </Tap>
);

/** Ein Blatt hat auf dem iPhone von selbst keinen Knopf zum Schließen. */
export const CancelButton = () => <BackButton text="cancel" />;
export const CloseButton = () => <BackButton text="close" />;
export const DoneButton = () => <BackButton text="noteDone" />;
