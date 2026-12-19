import type { CustomArtItem } from '../lib/bridge';

/**
 * FLX cosmetic catalog. The built-in items and IDs match the bundled FLX
 * client mod (CosmeticCatalog.java) and its `config/flxclient/cosmetics.json`.
 */

export type CosmeticCategoryId =
  | 'capes'
  | 'u'
  | 'd'
  | 'k'
  | 'head'
  | 'phone'
  | 'wings'
  | 'hats'
  | 'masks'
  | 'back'
  | 'other';

export type CosmeticRarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';

export type CosmeticGlyph =
  | 'cape'
  | 'wings'
  | 'crown'
  | 'top-hat'
  | 'mask'
  | 'shades'
  | 'horns'
  | 'halo'
  | 'cat'
  | 'phone'
  | 'badge'
  | 'lock';

export interface FlxCosmeticItem {
  id: string;
  name: string;
  description: string;
  /** `cape` items render on the player model; `cosmetic` items use the FLX collection config. */
  type: 'cape' | 'cosmetic';
  category: CosmeticCategoryId;
  rarity: CosmeticRarity;
  color: string;
  glyph: CosmeticGlyph;
  builtIn: boolean;
  dataUrl?: string;
  fileName?: string;
}

export interface CosmeticCategory {
  id: CosmeticCategoryId;
  label: string;
  blurb: string;
  /** The bundled FLX 1.1.4 mod has no built-in item for this category. */
  supported: boolean;
}

export const COSMETIC_CATEGORIES: CosmeticCategory[] = [
  {
    id: 'capes',
    label: 'Capes',
    blurb: 'Capes render on your player model in Minecraft with the FLX mod.',
    supported: true,
  },
  {
    id: 'u',
    label: 'U Cosmetic',
    blurb: 'No U cosmetic is included in the bundled FLX 1.1.4 mod yet.',
    supported: false,
  },
  {
    id: 'd',
    label: 'D Cosmetic',
    blurb: 'No D cosmetic is included in the bundled FLX 1.1.4 mod yet.',
    supported: false,
  },
  {
    id: 'k',
    label: 'K Cosmetic',
    blurb: 'No K cosmetic is included in the bundled FLX 1.1.4 mod yet.',
    supported: false,
  },
  {
    id: 'head',
    label: 'Head Cosmetics',
    blurb: 'Head accessories from the FLX collection. In-game model rendering for these needs a newer FLX mod.',
    supported: true,
  },
  {
    id: 'phone',
    label: 'Phone Cosmetics',
    blurb: 'No phone cosmetic is included in the bundled FLX 1.1.4 mod yet.',
    supported: false,
  },
  {
    id: 'wings',
    label: 'Wings',
    blurb: 'Wings from the FLX collection. In-game model rendering for these needs a newer FLX mod.',
    supported: true,
  },
  {
    id: 'hats',
    label: 'Hats',
    blurb: 'Hats from the FLX collection. In-game model rendering for these needs a newer FLX mod.',
    supported: true,
  },
  {
    id: 'masks',
    label: 'Masks',
    blurb: 'Masks from the FLX collection. In-game model rendering for these needs a newer FLX mod.',
    supported: true,
  },
  {
    id: 'back',
    label: 'Back Accessories',
    blurb: 'No built-in back accessory other than Wings is in the bundled FLX 1.1.4 mod.',
    supported: false,
  },
  {
    id: 'other',
    label: 'Other Wearables',
    blurb: 'Other FLX collection items. In-game model rendering for these needs a newer FLX mod.',
    supported: true,
  },
];

export const FLX_CATALOG: FlxCosmeticItem[] = [
  {
    id: 'flx_original',
    name: 'FLX Original',
    description: 'The red FLX cape.',
    type: 'cape',
    category: 'capes',
    rarity: 'LEGENDARY',
    color: '#e0343c',
    glyph: 'cape',
    builtIn: true,
  },
  {
    id: 'wings',
    name: 'Void Wings',
    description: 'Purple wings on your back.',
    type: 'cosmetic',
    category: 'wings',
    rarity: 'EPIC',
    color: '#8a5cd6',
    glyph: 'wings',
    builtIn: true,
  },
  {
    id: 'crown',
    name: 'Royal Crown',
    description: 'A gold crown for the top of your head.',
    type: 'cosmetic',
    category: 'hats',
    rarity: 'LEGENDARY',
    color: '#e0343c',
    glyph: 'crown',
    builtIn: true,
  },
  {
    id: 'top_hat',
    name: 'Top Hat',
    description: 'A tall black hat.',
    type: 'cosmetic',
    category: 'hats',
    rarity: 'RARE',
    color: '#3a3f4a',
    glyph: 'top-hat',
    builtIn: true,
  },
  {
    id: 'robo_mask',
    name: 'Robo Mask',
    description: 'A glowing robot face.',
    type: 'cosmetic',
    category: 'masks',
    rarity: 'EPIC',
    color: '#4cc9f0',
    glyph: 'mask',
    builtIn: true,
  },
  {
    id: 'shades',
    name: 'Shades',
    description: 'Dark glasses, zero glare.',
    type: 'cosmetic',
    category: 'masks',
    rarity: 'RARE',
    color: '#30343c',
    glyph: 'shades',
    builtIn: true,
  },
  {
    id: 'demon_horns',
    name: 'Demon Horns',
    description: 'Two red horns.',
    type: 'cosmetic',
    category: 'head',
    rarity: 'EPIC',
    color: '#e0343c',
    glyph: 'horns',
    builtIn: true,
  },
  {
    id: 'halo',
    name: 'Halo',
    description: 'A thin ring above your head.',
    type: 'cosmetic',
    category: 'head',
    rarity: 'LEGENDARY',
    color: '#f2d06b',
    glyph: 'halo',
    builtIn: true,
  },
  {
    id: 'mini_cat',
    name: 'Mini Cat',
    description: 'A small cat that follows you.',
    type: 'cosmetic',
    category: 'other',
    rarity: 'RARE',
    color: '#e07a34',
    glyph: 'cat',
    builtIn: true,
  },
];

export const DEFAULT_CAPE_ID = 'flx_original';

/**
 * Bundled capes shipped with the launcher. FLX Original is now the only
 * built-in cape, so this list is empty and no cape PNGs are shipped.
 */
export interface BundledCape {
  id: string;
  key: string;
  fileName: string;
  name: string;
  description: string;
  rarity: CosmeticRarity;
  color: string;
  dataUrl: string;
}




export const BUNDLED_CAPES: BundledCape[] = [];

export function bundledCapeById(id: string): BundledCape | undefined {
  return BUNDLED_CAPES.find((cape) => cape.id === id);
}

export function bundledCapesToItems(): FlxCosmeticItem[] {
  return BUNDLED_CAPES.map((cape) => ({
    id: cape.id,
    name: cape.name,
    description: cape.description,
    type: 'cape' as const,
    category: 'capes' as const,
    rarity: cape.rarity,
    color: cape.color,
    glyph: 'cape' as const,
    builtIn: true,
    dataUrl: cape.dataUrl,
    fileName: cape.fileName,
  }));
}

export function customCapesToItems(customCapes: CustomArtItem[]): FlxCosmeticItem[] {
  return customCapes.map((art) => {
    const bundled = bundledCapeById(art.id);
    return {
      id: art.id,
      name: bundled?.name ?? art.name,
      description: bundled?.description ?? art.description,
      type: 'cape' as const,
      category: 'capes' as const,
      rarity: bundled?.rarity ?? ('COMMON' as const),
      color: bundled?.color ?? '#4cc9f0',
      glyph: 'cape' as const,
      builtIn: Boolean(bundled),
      dataUrl: art.dataUrl,
      fileName: art.fileName,
    };
  });
}

export function customCosmeticsToItems(customCosmetics: CustomArtItem[]): FlxCosmeticItem[] {
  return customCosmetics.map((art) => ({
    id: art.id,
    name: art.name,
    description: art.description,
    type: 'cosmetic' as const,
    category: 'other' as const,
    rarity: 'COMMON' as const,
    color: '#4cc9f0',
    glyph: 'badge' as const,
    builtIn: false,
    dataUrl: art.dataUrl,
    fileName: art.fileName,
  }));
}

export function rarityTone(rarity: CosmeticRarity): string {
  switch (rarity) {
    case 'LEGENDARY':
      return 'legendary';
    case 'EPIC':
      return 'epic';
    case 'RARE':
      return 'rare';
    default:
      return 'common';
  }
}
