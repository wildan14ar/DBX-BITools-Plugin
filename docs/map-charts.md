# Map Chart Types Implementation

## Overview
Implemented 5 different map visualization types for BITools, all using ECharts with GeoJSON support.

## Map Types

### 1. Choropleth Map (Default)
- **Purpose**: Color regions based on values
- **Columns needed**: Region name, Value
- **Use case**: Sales by province, population by country
- **Example SQL**: 
  ```sql
  SELECT province, SUM(sales) as total 
  FROM orders 
  GROUP BY province
  ```

### 2. Bubble Map
- **Purpose**: Show sized circles at coordinates
- **Columns needed**: Latitude, Longitude, Size, Name
- **Use case**: City populations, store locations with sales volume
- **Example SQL**:
  ```sql
  SELECT city, lat, lon, population 
  FROM cities
  ```

### 3. Effect Scatter Map
- **Purpose**: Animated ripple effects at coordinates
- **Columns needed**: Latitude, Longitude, Size, Name
- **Use case**: Highlighting important locations, emergency events
- **Example SQL**: Same as Bubble Map

### 4. Flow Map
- **Purpose**: Show movement/flows between locations with animated arrows
- **Columns needed**: From Lat, From Lon, To Lat, To Lon, Value, From Name, To Name
- **Use case**: Shipping routes, migration patterns, data flow
- **Example SQL**:
  ```sql
  SELECT 
    origin_lat, origin_lon, 
    dest_lat, dest_lon, 
    shipment_count,
    origin_name, dest_name
  FROM shipments
  ```

### 5. Heatmap Map
- **Purpose**: Show density/intensity at coordinates
- **Columns needed**: Latitude, Longitude, Value
- **Use case**: User activity density, incident hotspots
- **Example SQL**:
  ```sql
  SELECT lat, lon, COUNT(*) as density 
  FROM events 
  GROUP BY lat, lon
  ```

## Configuration

### Map Source URL
Default: `https://cdn.jsdelivr.net/npm/echarts/map/json/world.json`

Alternative sources:
- Indonesia: `https://cdn.jsdelivr.net/npm/echarts/map/json/province/world.json` (need to verify)
- US States: `https://cdn.jsdelivr.net/npm/echarts/map/json/usa.json`
- China: `https://cdn.jsdelivr.net/npm/echarts/map/json/china.json`

### Region Property Name
- Default: `name`
- Must match the property name in the GeoJSON file
- For some maps it might be `NAME`, `admin`, etc.

## Implementation Details

### Files Modified
1. `src/types.ts` - Added `mapType` field to PanelConfig
2. `src/components/charts/MapChart.tsx` - Implemented all 5 map types
3. `src/components/Inspector.tsx` - Added UI for map type selection
4. `src/dashboard.ts` - Updated default config for map
5. `engine/src/tools/panel.rs` - Updated Rust default config
6. `engine/src/chart-config.json` - Added map config fields

### Key Features
- Dynamic column selection based on map type
- Color range customization
- Min/Max value override
- Label visibility toggle
- Interactive zoom and pan
- Tooltip with values

## Testing
All tests pass (167 tests).

## Build Status
Build successful, no errors.

## Notes
- All map types use the same GeoJSON source
- Effect Scatter and Bubble Map use similar columns but different visual representation
- Flow Map requires 7 columns (can be complex to configure)
- Heatmap has additional pointSize and blurSize controls
