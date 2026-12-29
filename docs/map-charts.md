# Map Chart Types Implementation

## Overview
Implemented 6 different map visualization types for BITools, all using ECharts with GeoJSON support.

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

### 6. 3D map (trial)
- **Purpose**: Regions raised by value; drag to turn
- **Columns needed**: Region name, Value
- **Notes**: Needs WebGL. Regions in front hide those behind, so prefer a choropleth when values must be compared. A part of the world shows the whole world.

## Configuration

### From provinces to districts
`mapDrill: true` with `mapRegion: "indonesia-districts"` starts at the provinces and opens the regencies and cities of the one that is clicked. The query returns districts; their values are joined per province with `yAgg` (`sum` by default).

### Map region
`mapRegion`: `indonesia` (38 provinces), `indonesia-districts` (514 regencies and cities; `mapProvince` shows those of one province), `world`, `asean`, `asia`, `middle-east`, `africa`, `europe`, `north-america`, `south-america` or `oceania`. All are bundled and work offline.

Region names ignore case, accents and punctuation, and common short forms and codes work (Jabar, DIY, 32, USA). Names that are not on the map are listed on the panel.

### Without coordinates
`placeBy: "region"` puts bubbles, ripples, heat and arrows in the middle of the regions that the data names.

### Zoom
`mapZoom` (start), `minZoom`, `maxZoom`, `mapCenter` ([longitude, latitude]), `mapRoam` (`both`, `zoom`, `move`, `none`) and `mapControls` (buttons). Only the buttons zoom; scrolling moves the dashboard and dragging moves the map. The view survives a refresh.

### Colors
`mapScale: "steps"` makes up to 5 classes with about as many values each. `legend: false` hides the scale.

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
- All map types use the bundled maps
- Effect Scatter and Bubble Map use similar columns but different visual representation
- Flow Map requires 7 columns (can be complex to configure)
- Heatmap has additional pointSize and blurSize controls
