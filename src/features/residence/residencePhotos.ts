import type { EstateId } from '@/engine';
import { getPropertyPhoto, type PropertyPhotoSource } from '@/features/investing/propertyPhotos';

const ESTATE_PHOTO_MAP: Readonly<Record<EstateId, string>> = {
  penthouse_suite: 're_nyc_penthouse',
  cliffside_villa: 're_miami_villa',
  chateau_estate: 're_london_townhouse',
  private_citadel: 're_dubai_resort',
};

export function getEstatePhoto(estateId: EstateId | null): PropertyPhotoSource {
  if (!estateId) {
    return getPropertyPhoto('re_miami_villa');
  }
  return getPropertyPhoto(ESTATE_PHOTO_MAP[estateId]);
}
