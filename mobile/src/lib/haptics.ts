import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const on = Platform.OS !== 'web';

export const haptic = {
  tap: () => void (on && Haptics.selectionAsync()),
  press: () => void (on && Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  success: () => void (on && Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => void (on && Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};
