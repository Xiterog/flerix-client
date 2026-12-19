import { SUPPORTED_VERSIONS } from './content';

/**
 * Official Minecraft key art shown beside each supported game version.
 * 1.21.4 is "The Garden Awakens" drop art; the rest follow in drop order.
 */
export const VERSION_ART: Record<string, string> = {
  '1.16.5': './images/banner-wilderness-bound.jpg',
  '1.20.1': './images/banner-mounts-of-mayhem.jpg',
  '1.20.4': './images/banner-copper-age.jpg',
  '1.21.1': './images/banner-spring-to-life.jpg',
  '1.21.4': './images/banner-garden-awakens.jpg',
};

export function artForVersion(version: string): string {
  if (VERSION_ART[version]) return VERSION_ART[version];
  return VERSION_ART[SUPPORTED_VERSIONS[0]] ?? './images/banner-garden-awakens.jpg';
}
