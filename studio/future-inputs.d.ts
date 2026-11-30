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

export interface WardrobeItem {
  id: string;
  source: File;
  category?: 'tops' | 'bottoms' | 'full' | 'shoes' | 'acc';
  cutout?: Blob;
}

export interface WardrobeLook {
  characterId: string;
  itemIds: string[];
}

/** A server implementation may call a provider only after explicit user approval. */
export interface VirtualTryOn {
  render(look: WardrobeLook, signal: AbortSignal): Promise<Blob>;
}

export interface WardrobePreparation {
  classify(source: File, signal: AbortSignal): Promise<WardrobeItem['category']>;
  removeBackground(source: File, signal: AbortSignal): Promise<Blob>;
}
