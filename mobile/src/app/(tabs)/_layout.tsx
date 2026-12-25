import { View } from 'react-native';

import { TABS } from '../../core/tabs';
import { ModeFrame } from '../../features/ModeFrame';
import { Welcome } from '../../features/Welcome';
import { showsWelcome, useApp } from '../../state/store';
import { TabPager } from '../../ui/TabPager';

export default function TabLayout() {
  // Kein eigener Bildschirm: So gibt es nichts, wohin man zurückwischen könnte.
  if (useApp(showsWelcome)) return <Welcome />;
  return (
    <View style={{ flex: 1 }}>
      <TabPager>
        {TABS.map((tab) => <TabPager.Screen key={tab} name={tab} />)}
      </TabPager>
      <ModeFrame />
    </View>
  );
}
