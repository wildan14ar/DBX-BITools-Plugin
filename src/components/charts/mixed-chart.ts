import * as echarts from 'echarts';
import type { PanelConfig } from '../../types';
import type { QueryResult } from '../../types';

export function buildMixedOption(
  result: QueryResult,
  config: PanelConfig
): echarts.EChartsOption {
  const mixedConfig = config.mixedConfig || [];
  const xColumn = config.xColumn ?? 0;

  // Extract x-axis data
  const xData = result.rows.map(row => String(row[xColumn] ?? ''));

  // Build series array
  const series: any[] = [];
  const yAxisConfigs: any[] = [];

  mixedConfig.forEach((seriesConfig, index) => {
    const column = seriesConfig.column;
    const type = seriesConfig.type;
    const axis = seriesConfig.axis || 'primary';
    const color = seriesConfig.color;

    // Extract data for this series
    const data = result.rows.map(row => {
      const value = row[column];
      return typeof value === 'number' ? value : parseFloat(String(value)) || 0;
    });

    const seriesItem: any = {
      name: result.columns[column]?.name || `Series ${index + 1}`,
      type: type === 'area' ? 'line' : type,
      data: data,
      smooth: seriesConfig.smooth ?? false,
      showSymbol: seriesConfig.showSymbols ?? true,
      symbolSize: seriesConfig.symbolSize ?? 6,
      itemStyle: color ? { color } : undefined,
      label: {
        show: seriesConfig.showLabels ?? false,
        position: 'top',
      },
      areaStyle: type === 'area' ? { opacity: seriesConfig.opacity ?? 0.3 } : undefined,
      lineStyle: type === 'line' || type === 'area' ? { width: 2 } : undefined,
      barWidth: seriesConfig.barWidth ?? '60%',
    };

    // Assign to yAxisIndex
    if (axis === 'secondary') {
      seriesItem.yAxisIndex = 1;
      // Ensure we have a secondary y-axis config
      if (yAxisConfigs.length < 2) {
        yAxisConfigs[1] = {
          type: 'value',
          position: 'right',
          axisLine: { show: true },
          axisLabel: { show: true },
        };
      }
    } else {
      seriesItem.yAxisIndex = 0;
    }

    series.push(seriesItem);
  });

  // Build y-axis configs
  if (yAxisConfigs.length === 0) {
    yAxisConfigs.push({
      type: 'value',
      axisLine: { show: true },
      axisLabel: { show: true },
    });
  }

  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
    },
    legend: {
      show: true,
      top: 0,
    },
    grid: {
      left: '3%',
      right: '4%',
      bottom: '3%',
      top: '15%',
      containLabel: true,
    },
    xAxis: {
      type: 'category',
      data: xData,
      axisLine: { show: true },
      axisLabel: { show: true },
    },
    yAxis: yAxisConfigs,
    series: series,
  };
}
