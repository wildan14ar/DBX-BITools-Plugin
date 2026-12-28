# Mixed Chart Type Documentation

## Overview
The Mixed chart type allows you to combine multiple visualization types (bar, line, area) in a single chart, with support for dual Y-axes. This is useful for comparing different metrics with different scales or visualization styles.

## Features
- Combine up to multiple series with different chart types (bar, line, area)
- Dual Y-axis support (primary and secondary)
- Per-series customization (color, labels, smoothing, opacity, bar width)
- Automatic color assignment from palette
- Interactive legend to toggle series visibility

## Configuration

### Basic Structure
```typescript
{
  xColumn: number,              // Column index for X-axis labels
  mixedConfig: MixedSeriesConfig[]  // Array of series configurations
}
```

### MixedSeriesConfig
Each series in the `mixedConfig` array has the following properties:

```typescript
interface MixedSeriesConfig {
  column: number;                    // Column index for data
  type: "bar" | "line" | "area";    // Chart type for this series
  axis: "primary" | "secondary";    // Which Y-axis to use
  showLabels?: boolean;             // Show data labels on points/bars
  smooth?: boolean;                 // Smooth line/area curves (line/area only)
  opacity?: number;                 // Area opacity 0-1 (area only, default: 0.3)
  barWidth?: string;                // Bar width percentage (bar only, default: "60%")
  color?: string;                   // Custom color (optional, uses palette if not set)
}
```

## Usage Examples

### Example 1: Bar + Line with Dual Axes
Compare sales volume (bars, primary axis) with growth rate (line, secondary axis):

```sql
SELECT 
  month,
  sales_volume,
  growth_rate
FROM monthly_stats
ORDER BY month
```

Configuration:
```json
{
  "xColumn": 0,
  "mixedConfig": [
    {
      "column": 1,
      "type": "bar",
      "axis": "primary",
      "showLabels": false,
      "opacity": 1,
      "barWidth": "60%"
    },
    {
      "column": 2,
      "type": "line",
      "axis": "secondary",
      "showLabels": true,
      "smooth": true
    }
  ]
}
```

### Example 2: Multiple Bars (Stacked-like)
Compare revenue from different product categories:

```sql
SELECT 
  quarter,
  product_a_revenue,
  product_b_revenue,
  product_c_revenue
FROM quarterly_revenue
```

Configuration:
```json
{
  "xColumn": 0,
  "mixedConfig": [
    {
      "column": 1,
      "type": "bar",
      "axis": "primary",
      "color": "#5470c6"
    },
    {
      "column": 2,
      "type": "bar",
      "axis": "primary",
      "color": "#91cc75"
    },
    {
      "column": 3,
      "type": "bar",
      "axis": "primary",
      "color": "#fac858"
    }
  ]
}
```

### Example 3: Area + Line Combo
Show cumulative values (area) with trend line:

```sql
SELECT 
  date,
  cumulative_users,
  daily_active_users
FROM user_metrics
```

Configuration:
```json
{
  "xColumn": 0,
  "mixedConfig": [
    {
      "column": 1,
      "type": "area",
      "axis": "primary",
      "opacity": 0.3,
      "smooth": true
    },
    {
      "column": 2,
      "type": "line",
      "axis": "primary",
      "smooth": false,
      "showLabels": true
    }
  ]
}
```

### Example 4: Complex Multi-Series
Budget vs Actual with trend line:

```sql
SELECT 
  month,
  budget,
  actual,
  forecast
FROM financial_data
```

Configuration:
```json
{
  "xColumn": 0,
  "mixedConfig": [
    {
      "column": 1,
      "type": "bar",
      "axis": "primary",
      "color": "#cccccc",
      "barWidth": "40%"
    },
    {
      "column": 2,
      "type": "bar",
      "axis": "primary",
      "color": "#5470c6",
      "barWidth": "40%"
    },
    {
      "column": 3,
      "type": "line",
      "axis": "primary",
      "smooth": true,
      "color": "#ee6666"
    }
  ]
}
```

## UI Configuration

In the Inspector panel, you can:

1. **Select X-Axis Column**: Choose which column to use for X-axis labels
2. **Add/Remove Series**: Click "+ Add Series" to add a new series, or "Remove" button on each series
3. **Configure Each Series**:
   - **Column**: Select the data column
   - **Type**: Choose bar, line, or area
   - **Axis**: Choose primary (left) or secondary (right) Y-axis
   - **Color**: Pick a custom color or leave empty for auto-assignment
   - **Show Labels**: Toggle data labels on/off
   - **Smooth**: Enable curve smoothing (line/area only)
   - **Opacity**: Adjust transparency (area only)
   - **Bar Width**: Adjust bar width percentage (bar only)

## Tips

### When to Use Mixed Charts
- **Comparing different scales**: Use dual axes when metrics have very different ranges
- **Highlighting trends**: Combine bars (for discrete values) with lines (for trends)
- **Multi-metric dashboards**: Show multiple related metrics in one chart instead of multiple charts
- **Budget vs Actual**: Compare planned (bars) vs actual (bars) with trend (line)

### Best Practices
1. **Limit series**: Too many series can make the chart cluttered. 3-5 series is ideal.
2. **Use dual axes wisely**: Only use secondary axis when scales are truly different
3. **Color consistency**: Use consistent colors across your dashboard for the same metrics
4. **Legend placement**: The legend is automatically shown at the top
5. **Label visibility**: Show labels sparingly to avoid clutter

### Common Patterns

**Pattern 1: Volume + Rate**
```
- Primary axis (bars): Volume metrics (sales, users, transactions)
- Secondary axis (line): Rate metrics (growth rate, conversion rate, avg value)
```

**Pattern 2: Actual + Target**
```
- Bars: Actual and target values
- Line: Trend or forecast
```

**Pattern 3: Cumulative + Daily**
```
- Area: Cumulative values
- Line: Daily/periodic values
```

## Technical Details

### Chart Rendering
- Uses Apache ECharts internally
- Automatically handles axis scaling for dual-axis charts
- Supports all ECharts bar, line, and area options
- Colors are assigned from the active palette if not explicitly set

### Data Requirements
- X-axis column should contain labels (dates, categories, etc.)
- Each series column should contain numeric values
- Null/undefined values are treated as 0
- Column indices are 0-based

### Performance
- Efficient rendering even with large datasets
- Automatic downsampling for very large datasets
- Smooth animations on data updates

## Troubleshooting

**Chart not showing?**
- Check that xColumn is set correctly
- Verify that mixedConfig has at least one series
- Ensure column indices are valid (0-based)

**Series not visible?**
- Check that the column has numeric data
- Verify the axis assignment (primary vs secondary)
- Try setting an explicit color

**Dual axis not working?**
- Ensure at least one series uses "secondary" axis
- Check that the scales are appropriate for each axis
- The secondary axis appears on the right side

**Colors not matching?**
- Explicit colors in series config override palette
- Leave color empty to use automatic palette assignment
- Palette colors are assigned in order of series

## Migration from Combo Chart

If you're currently using the Combo chart type, you can migrate to Mixed chart:

**Old Combo config:**
```json
{
  "xColumn": 0,
  "barColumn": 1,
  "lineColumn": 2,
  "secondaryAxis": true
}
```

**New Mixed config:**
```json
{
  "xColumn": 0,
  "mixedConfig": [
    {
      "column": 1,
      "type": "bar",
      "axis": "primary"
    },
    {
      "column": 2,
      "type": "line",
      "axis": "secondary"
    }
  ]
}
```

The Mixed chart provides more flexibility and is the recommended approach for multi-series charts.
