import Constants from 'expo-constants';
import { Platform } from 'react-native';

import type { FoodSource } from '../core/open-food';

/** Im Browser der Vorschau darf eine Seite diesen Kopf nicht selbst setzen. */
export const openFood: FoodSource = {
  fetch: (url, init) => fetch(url, init),
  userAgent: Platform.OS === 'web' ? undefined : `DSCPLN/${Constants.expoConfig?.version ?? '0'}`,
};
export const OPEN_FOOD_URL = 'https://world.openfoodfacts.org';
