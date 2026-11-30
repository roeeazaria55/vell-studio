/** Private inputs for a future character generator. No upload or provider is connected. */
export interface CustomCharacter {
  id: string;
  ageYears: number;
  heightCm: number;
  weightKg?: number;
  build: 'Slim' | 'Regular' | 'Athletic' | 'Broad';
  shoulderWidthCm?: number;
  waistCircumferenceCm?: number;
  legLengthCm?: number;
  faceDescription: string;
  hair: { color: string; style: string };
  referencePhotos: File[];
  fullBodyPhoto?: File;
}

export type GarmentCategory = 'tops' | 'bottoms' | 'outerwear' | 'shoes' | 'accessories';

export interface Garment {
  id: string;
  name: string;
  source: File;
  category: GarmentCategory;
  createdAt: number;
}

export interface WardrobeOutfit {
  characterId: string;
  topId: string | null;
  bottomId: string | null;
  outerwearId: string | null;
  shoesId: string | null;
  accessoryIds: string[];
}

export interface GarmentEngine {
  read(characterId: string): Promise<{items: Garment[]; outfit: WardrobeOutfit}>;
  save(item: {id?: string; name: string; category: GarmentCategory; source?: File}): Promise<boolean>;
  remove(id: string): Promise<void>;
  toggle(characterId: string, id: string): Promise<void>;
}

/** Future server adapter. Provider calls require explicit approval for transfer or charges. */
export interface GarmentRenderProvider {
  prepare(source: File, signal: AbortSignal): Promise<Blob>;
  render(outfit: WardrobeOutfit, garments: readonly Garment[], signal: AbortSignal): Promise<Blob>;
}
