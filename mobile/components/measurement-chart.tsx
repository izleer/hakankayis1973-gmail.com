import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatNumber, formatShortDate } from '@/src/lib/format';
import { barRatio, type MeasurementSeries } from '@/src/lib/measurements';
import { serif } from '@/components/ui';
import { theme } from '@/src/theme';

/**
 * Ölçüm gelişim grafiği.
 *
 * Ek bağımlılık gerektirmemesi için `react-native-svg` yerine yalnızca View
 * çubukları kullanır. Her birim ayrı bir kartta gösterilir; çubuk yüksekliği
 * serinin en düşük ve en yüksek değeri arasında ölçeklenir. Çok sayıda ölçüm
 * yatay kaydırılabilir.
 */

const TRACK_HEIGHT = 88;
const MIN_BAR_HEIGHT = 5;

function unitSuffix(unit: string): string {
  return unit ? ` ${unit}` : '';
}

function deltaLabel(series: MeasurementSeries): string {
  if (series.delta === 0) return 'Değişim yok';
  const arrow = series.delta > 0 ? '↑' : '↓';
  const sign = series.delta > 0 ? '+' : '-';
  return `${arrow} ${sign}${formatNumber(Math.abs(series.delta))}${unitSuffix(series.unit)}`;
}

export function MeasurementChart({ series }: { series: MeasurementSeries[] }) {
  if (series.length === 0) return null;

  return (
    <View style={styles.wrap}>
      {series.map((item) => {
        const suffix = unitSuffix(item.unit);
        const label = `${item.unit ? `${item.unit} ölçümleri` : 'Ölçümler'}, ` +
          `en düşük ${formatNumber(item.min)}${suffix}, en yüksek ${formatNumber(item.max)}${suffix}`;
        return (
          <View key={item.unit || 'unitless'} style={styles.card} accessible accessibilityLabel={label}>
            <View style={styles.head}>
              <Text style={styles.title}>
                {item.unit ? `${item.unit} ölçümleri` : 'Ölçümler'}
              </Text>
              <Text style={styles.count}>{item.points.length} kayıt</Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.bars}
            >
              {item.points.map((point) => {
                const height = Math.max(
                  MIN_BAR_HEIGHT,
                  Math.round(barRatio(point.value, item.min, item.max) * TRACK_HEIGHT),
                );
                return (
                  <View key={point.id} style={styles.barItem}>
                    <Text style={styles.barValue} numberOfLines={1}>
                      {formatNumber(point.value)}
                    </Text>
                    <View style={styles.track}>
                      <View style={[styles.fill, { height }]} />
                    </View>
                    <Text style={styles.barDate} numberOfLines={1}>
                      {formatShortDate(point.occurredAt)}
                    </Text>
                  </View>
                );
              })}
            </ScrollView>

            <View style={styles.foot}>
              <Text style={styles.footText}>
                En düşük {formatNumber(item.min)}
                {suffix} · En yüksek {formatNumber(item.max)}
                {suffix}
              </Text>
              <Text style={[styles.delta, item.delta < 0 && styles.deltaDown]}>{deltaLabel(item)}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: theme.space.sm },
  card: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.line,
    borderRadius: theme.radius.lg,
    padding: theme.space.lg,
    gap: theme.space.md,
    ...theme.shadow.card,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space.sm },
  title: { fontFamily: serif, fontSize: 16, fontWeight: '600', color: theme.colors.ink },
  count: { fontSize: 11, color: theme.colors.muted },
  bars: { gap: theme.space.md, paddingRight: theme.space.xs, minWidth: '100%' },
  barItem: { width: 46, alignItems: 'center', gap: 4 },
  barValue: { fontSize: 11, fontWeight: '700', color: theme.colors.green },
  track: {
    width: 26,
    height: TRACK_HEIGHT,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.surfaceMuted,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  fill: { width: '100%', backgroundColor: theme.colors.green },
  barDate: { fontSize: 9.5, color: theme.colors.muted },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space.sm, flexWrap: 'wrap' },
  footText: { fontSize: 11, color: theme.colors.muted, flexShrink: 1 },
  delta: { fontSize: 12, fontWeight: '700', color: theme.colors.green },
  deltaDown: { color: theme.colors.danger },
});
