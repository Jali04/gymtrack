import type { StyleProp, ViewStyle } from 'react-native';

import type { Area } from '../core/exercises';
import { t } from '../lib/i18n';
import { Segments } from './Segments';

/** Alle · Kraft · Mobility */
export const AreaFilter = ({ value, onChange, style }: { value: Area; onChange: (area: Area) => void; style?: StyleProp<ViewStyle> }) => (
  <Segments
    options={[['all', t('areaAll')], ['gym', t('areaGym')], ['mobility', t('areaMobility')]]}
    value={value}
    onChange={onChange}
    label={t('areaFilter')}
    hint={t('areaFilter')}
    style={style}
  />
);
