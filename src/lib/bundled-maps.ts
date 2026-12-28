// GeoJSON maps bundled with BITools for offline use
import worldMap from "./maps/world";
import indonesiaMap from "./maps/indonesia";

export const BUNDLED_MAPS: Record<string, any> = {
  world: worldMap,
  indonesia: indonesiaMap,
};

export function getBundledMap(name: string): any | null {
  return BUNDLED_MAPS[name.toLowerCase()] || null;
}

export const BUNDLED_MAP_NAMES = Object.keys(BUNDLED_MAPS);
