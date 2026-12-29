// GeoJSON maps bundled with BITools for offline use
import worldMap from "./maps/world";
import indonesiaMap from "./maps/indonesia";
import districtMap from "./maps/indonesia-districts";

type Ring = Array<[number, number]>;
interface Region {
  /** `aliases` holds other names and codes, such as ISO codes. */
  properties: { name: string; aliases: string[]; province?: string };
  geometry: { type: "Polygon"; coordinates: Ring[] } | { type: "MultiPolygon"; coordinates: Ring[][] };
}
export interface GeoMap { type: string; features: Region[] }

/** The provinces that `mapProvince` can name. */
export const PROVINCES = indonesiaMap.features.map(({ properties }) => properties.name).sort();

const districtsOf = (province: string) => `districts-${province}`;

export const BUNDLED_MAPS: Record<string, GeoMap> = {
  world: worldMap,
  indonesia: indonesiaMap,
  districts: districtMap,
  ...Object.fromEntries(PROVINCES.map((province) => [
    districtsOf(province),
    { ...districtMap, features: districtMap.features.filter(({ properties }) => properties.province === province) },
  ])),
};

interface MapFrame {
  label: string;
  /** Which bundled map it shows. */
  map: string;
  /** The part to show: [west, north] and [east, south]. */
  bounds?: [[number, number], [number, number]];
  /** Width of a degree against its height, so that shapes near the equator are not squeezed. */
  aspect?: number;
}

/** What `mapRegion` can be: a whole map, or a part of the world. */
export const MAP_REGIONS: Record<string, MapFrame> = {
  indonesia: { label: "Indonesia", map: "indonesia", aspect: 1 },
  "indonesia-districts": { label: "Indonesia, regencies and cities", map: "districts", aspect: 1 },
  world: { label: "World", map: "world" },
  asean: { label: "Southeast Asia", map: "world", bounds: [[92, 28], [142, -11]], aspect: 1 },
  asia: { label: "Asia", map: "world", bounds: [[26, 56], [150, -11]], aspect: 0.85 },
  "middle-east": { label: "Middle East", map: "world", bounds: [[25, 43], [64, 12]], aspect: 0.88 },
  africa: { label: "Africa", map: "world", bounds: [[-19, 38], [52, -36]], aspect: 1 },
  europe: { label: "Europe", map: "world", bounds: [[-25, 71], [45, 34]], aspect: 0.62 },
  "north-america": { label: "North America", map: "world", bounds: [[-168, 72], [-52, 7]] },
  "south-america": { label: "South America", map: "world", bounds: [[-82, 13], [-34, -56]], aspect: 0.92 },
  oceania: { label: "Oceania", map: "world", bounds: [[110, 0], [180, -48]], aspect: 0.9 },
};

/** The part of the world a panel shows; `mapProvince` narrows the districts to one province. */
export function areaOf({ mapRegion, mapProvince }: { mapRegion?: string; mapProvince?: string }): MapFrame {
  const frame = MAP_REGIONS[mapRegionOf(mapRegion)];
  const province = frame.map === "districts" && mapProvince ? regionOnMap("indonesia", mapProvince) : undefined;
  return province ? { ...frame, map: districtsOf(province) } : frame;
}

const provinces = new Map(districtMap.features.map(({ properties }) => [properties.name, properties.province!]));
/** The province of a regency or city, by its name on the map. */
export const provinceOf = (district: string) => provinces.get(district);

const mapOf = (key: string) => (BUNDLED_MAPS[key] ? key : MAP_REGIONS[mapRegionOf(key)].map);

export const mapRegionOf = (region = "world") => (MAP_REGIONS[region.toLowerCase()] ? region.toLowerCase() : "world");

/** Spellings that the maps themselves do not have. */
const ALIASES: Record<string, Record<string, string[]>> = {
  indonesia: {
    "Aceh": ["Nanggroe Aceh Darussalam", "NAD", "DI Aceh"],
    "DKI Jakarta": ["Jakarta", "Jakarta Raya", "Daerah Khusus Ibukota Jakarta", "Daerah Khusus Jakarta", "DKJ"],
    "DI Yogyakarta": ["Yogyakarta", "Jogjakarta", "Jogja", "DIY", "Daerah Istimewa Yogyakarta"],
    "Kepulauan Bangka Belitung": ["Bangka Belitung", "Babel", "Kep Bangka Belitung"],
    "Kepulauan Riau": ["Kepri", "Kep Riau", "Riau Islands"],
    "Nusa Tenggara Barat": ["NTB", "West Nusa Tenggara"],
    "Nusa Tenggara Timur": ["NTT", "East Nusa Tenggara"],
    "Jawa Barat": ["Jabar", "West Java"],
    "Jawa Tengah": ["Jateng", "Central Java"],
    "Jawa Timur": ["Jatim", "East Java"],
    "Sumatera Utara": ["Sumut", "Sumatra Utara", "North Sumatra"],
    "Sumatera Barat": ["Sumbar", "Sumatra Barat", "West Sumatra"],
    "Sumatera Selatan": ["Sumsel", "Sumatra Selatan", "South Sumatra"],
    "Kalimantan Barat": ["Kalbar", "West Kalimantan"],
    "Kalimantan Tengah": ["Kalteng", "Central Kalimantan"],
    "Kalimantan Selatan": ["Kalsel", "South Kalimantan"],
    "Kalimantan Timur": ["Kaltim", "East Kalimantan"],
    "Kalimantan Utara": ["Kaltara", "North Kalimantan"],
    "Sulawesi Utara": ["Sulut", "North Sulawesi"],
    "Sulawesi Tengah": ["Sulteng", "Central Sulawesi"],
    "Sulawesi Selatan": ["Sulsel", "South Sulawesi"],
    "Sulawesi Tenggara": ["Sultra", "Southeast Sulawesi"],
    "Sulawesi Barat": ["Sulbar", "West Sulawesi"],
    "Maluku Utara": ["Malut", "North Maluku"],
    "Papua Barat": ["West Papua"],
    "Papua Barat Daya": ["Southwest Papua"],
    "Papua Selatan": ["South Papua"],
    "Papua Tengah": ["Central Papua"],
    "Papua Pegunungan": ["Highland Papua"],
  },
  world: {
    "United States": ["Amerika", "AS"],
    "United Kingdom": ["UK", "Great Britain", "Inggris"],
    "Czechia": ["Czech Republic"],
    "Democratic Republic of the Congo": ["DR Congo", "DRC", "Congo, Democratic Republic of the", "Congo, The Democratic Republic of the"],
    "Congo": ["Republic of the Congo", "Congo-Brazzaville"],
    "South Korea": ["Korea, Republic of", "Korsel"],
    "North Korea": ["Korea, Democratic People's Republic of", "Korut"],
    "Vietnam": ["Viet Nam"],
    "Turkey": ["Türkiye"],
    "Myanmar": ["Burma"],
    "Iran": ["Iran, Islamic Republic of"],
    "United Arab Emirates": ["UAE"],
    "China": ["Tiongkok", "Cina", "RRC"],
    "eSwatini": ["Swaziland"],
  },
};

/** Spelling without case, accents, punctuation or the word for province or regency. A city keeps "Kota": Bandung is both. */
const plain = (name: string) =>
  name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^\s*(provinsi|propinsi|prov\.?|kabupaten|kab\.?)\s+/, "").replace(/^\s*(kota\s+adm\w*\.?|adm\w*\.?\s+kota)\s+/, "kota ").replace(/^\s*adm\w*\.?\s+/, "").replace(/\s+regency\s*$/, "").replace(/[^a-z0-9]/g, "");

const once = <T>(make: (map: string) => T) => {
  const made: Record<string, T> = {};
  return (map: string) => (made[map] ??= make(map));
};

// Later entries win, so a region's own name goes before the alias of another one.
const lookup = once((map) => new Map([
  ...BUNDLED_MAPS[map].features.flatMap(({ properties }) => properties.aliases.map((alias) => [plain(alias), properties.name] as const)),
  ...Object.entries(ALIASES[map] ?? {}).flatMap(([name, others]) => others.map((other) => [plain(other), name] as const)),
  ...BUNDLED_MAPS[map].features.map(({ properties: { name } }) => [plain(name), name] as const),
]));

/**
 * The name on the map for a region as the data spells it, or undefined when the
 * map has no such region. `map` is a bundled map or a key of MAP_REGIONS.
 */
export function regionOnMap(map: string, name: string): string | undefined {
  const own = mapOf(map);
  // Without its dot, a district code can be one of BPS, which numbers other districts.
  if (own.startsWith("districts") && /^\s*\d{4}\s*$/.test(name)) return undefined;
  return lookup(own).get(plain(name));
}

function ringCenter(ring: Ring) {
  let [area, x, y] = [0, 0, 0];
  for (let i = 0; i < ring.length - 1; i += 1) {
    const [[ax, ay], [bx, by]] = [ring[i], ring[i + 1]];
    const cross = ax * by - bx * ay;
    area += cross;
    x += (ax + bx) * cross;
    y += (ay + by) * cross;
  }
  return area ? { area: Math.abs(area), center: [x / (3 * area), y / (3 * area)] as [number, number] } : { area: 0, center: ring[0] };
}

const centers = once((map) => new Map(BUNDLED_MAPS[map].features.map(({ properties, geometry }) => {
  const outlines = geometry.type === "Polygon" ? [geometry.coordinates[0]] : geometry.coordinates.map((polygon) => polygon[0]);
  // The largest part: the middle between islands is often sea.
  const largest = outlines.map(ringCenter).reduce((a, b) => (b.area > a.area ? b : a));
  return [properties.name, largest.center] as const;
})));

/** Longitude and latitude of the middle of a region, by its name on the map. */
export const regionCenter = (map: string, name: string) => centers(mapOf(map)).get(name);
