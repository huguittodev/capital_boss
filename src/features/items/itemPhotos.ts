import type { ImageProps } from 'expo-image';

import type { CollectionCategoryId } from '@/config/items';
import type { EvModelId, FacilityId } from '@/engine';

export type ItemPhotoSource = NonNullable<ImageProps['source']>;

export const FACILITY_PHOTOS: Readonly<Record<FacilityId, ItemPhotoSource>> = {
  garage: require('../../../assets/images/items/facility_garage.webp') as ItemPhotoSource,
  hangar: require('../../../assets/images/items/facility_hangar.webp') as ItemPhotoSource,
  harbor: require('../../../assets/images/items/facility_harbor.webp') as ItemPhotoSource,
};

export const VEHICLE_PHOTOS = {
  car_golfino: require('../../../assets/images/items/car_golfino.webp') as ItemPhotoSource,
  car_corollaire: require('../../../assets/images/items/car_corollaire.webp') as ItemPhotoSource,
  car_dmw_m4: require('../../../assets/images/items/car_dmw_m4.webp') as ItemPhotoSource,
  car_porsha_911: require('../../../assets/images/items/car_porsha_911.webp') as ItemPhotoSource,
  car_ferari_488: require('../../../assets/images/items/car_ferari_488.webp') as ItemPhotoSource,
  car_lamborini: require('../../../assets/images/items/car_lamborini.webp') as ItemPhotoSource,
  car_rolce_phantom: require('../../../assets/images/items/car_rolce_phantom.webp') as ItemPhotoSource,
  car_bugati: require('../../../assets/images/items/car_bugati.webp') as ItemPhotoSource,
  air_cesna: require('../../../assets/images/items/air_cesna.webp') as ItemPhotoSource,
  air_pilato: require('../../../assets/images/items/air_pilato.webp') as ItemPhotoSource,
  air_learjetta: require('../../../assets/images/items/air_learjetta.webp') as ItemPhotoSource,
  air_gulfstreamo: require('../../../assets/images/items/air_gulfstreamo.webp') as ItemPhotoSource,
  air_boing_vip: require('../../../assets/images/items/air_boing_vip.webp') as ItemPhotoSource,
  yacht_baylinera: require('../../../assets/images/items/yacht_baylinera.webp') as ItemPhotoSource,
  yacht_sunseeka: require('../../../assets/images/items/yacht_sunseeka.webp') as ItemPhotoSource,
  yacht_azimuta: require('../../../assets/images/items/yacht_azimuta.webp') as ItemPhotoSource,
  yacht_lurssena: require('../../../assets/images/items/yacht_lurssena.webp') as ItemPhotoSource,
} as const satisfies Readonly<Record<string, ItemPhotoSource>>;

export const COLLECTION_ITEM_PHOTOS = {
  coin_silver_mint: require('../../../assets/images/items/coin_silver_mint.webp') as ItemPhotoSource,
  coin_imperial_ducat: require('../../../assets/images/items/coin_imperial_ducat.webp') as ItemPhotoSource,
  coin_sovereign_1887: require('../../../assets/images/items/coin_sovereign_1887.webp') as ItemPhotoSource,
  coin_double_eagle: require('../../../assets/images/items/coin_double_eagle.webp') as ItemPhotoSource,
  art_harbor_sketch: require('../../../assets/images/items/art_harbor_sketch.webp') as ItemPhotoSource,
  art_venetian_sunset: require('../../../assets/images/items/art_venetian_sunset.webp') as ItemPhotoSource,
  art_monarch_portrait: require('../../../assets/images/items/art_monarch_portrait.webp') as ItemPhotoSource,
  art_starry_metropolis: require('../../../assets/images/items/art_starry_metropolis.webp') as ItemPhotoSource,
  retro_citron_2cv: require('../../../assets/images/items/retro_citron_2cv.webp') as ItemPhotoSource,
  retro_mustango_67: require('../../../assets/images/items/retro_mustango_67.webp') as ItemPhotoSource,
  retro_merceda_300sl: require('../../../assets/images/items/retro_merceda_300sl.webp') as ItemPhotoSource,
  retro_ferari_250gto: require('../../../assets/images/items/retro_ferari_250gto.webp') as ItemPhotoSource,
  jewel_chronograph: require('../../../assets/images/items/jewel_chronograph.webp') as ItemPhotoSource,
  jewel_emerald_tiara: require('../../../assets/images/items/jewel_emerald_tiara.webp') as ItemPhotoSource,
  jewel_royal_sapphire: require('../../../assets/images/items/jewel_royal_sapphire.webp') as ItemPhotoSource,
  jewel_crown_diamond: require('../../../assets/images/items/jewel_crown_diamond.webp') as ItemPhotoSource,
  island_coral_cay: require('../../../assets/images/items/island_coral_cay.webp') as ItemPhotoSource,
  island_azure_atoll: require('../../../assets/images/items/island_azure_atoll.webp') as ItemPhotoSource,
  island_emerald_isle: require('../../../assets/images/items/island_emerald_isle.webp') as ItemPhotoSource,
} as const satisfies Readonly<Record<string, ItemPhotoSource>>;

export const COLLECTION_CATEGORY_PHOTOS: Readonly<Record<CollectionCategoryId, ItemPhotoSource>> = {
  coins: COLLECTION_ITEM_PHOTOS.coin_double_eagle,
  paintings: COLLECTION_ITEM_PHOTOS.art_venetian_sunset,
  retro_cars: COLLECTION_ITEM_PHOTOS.retro_merceda_300sl,
  jewelry: COLLECTION_ITEM_PHOTOS.jewel_crown_diamond,
  islands: COLLECTION_ITEM_PHOTOS.island_azure_atoll,
};

export const EV_MODEL_PHOTOS: Readonly<Record<EvModelId, ItemPhotoSource>> = {
  ev_compact: VEHICLE_PHOTOS.car_golfino,
  ev_suv: VEHICLE_PHOTOS.car_dmw_m4,
  ev_gt: VEHICLE_PHOTOS.car_porsha_911,
  ev_hyper: VEHICLE_PHOTOS.car_bugati,
};

export function getFacilityPhoto(facilityId: FacilityId): ItemPhotoSource {
  return FACILITY_PHOTOS[facilityId];
}

export function getVehiclePhoto(itemId: string): ItemPhotoSource {
  return (VEHICLE_PHOTOS as Readonly<Record<string, ItemPhotoSource>>)[itemId] ?? FACILITY_PHOTOS.garage;
}

export function getCollectionItemPhoto(itemId: string): ItemPhotoSource {
  return (
    (COLLECTION_ITEM_PHOTOS as Readonly<Record<string, ItemPhotoSource>>)[itemId] ??
    COLLECTION_CATEGORY_PHOTOS.coins
  );
}

export function getCollectionCategoryPhoto(categoryId: CollectionCategoryId): ItemPhotoSource {
  return COLLECTION_CATEGORY_PHOTOS[categoryId];
}

export function getEvModelPhoto(modelId: EvModelId): ItemPhotoSource {
  return EV_MODEL_PHOTOS[modelId] ?? VEHICLE_PHOTOS.car_golfino;
}
