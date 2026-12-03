import type { ImageProps } from 'expo-image';

import type { CollectionCategoryId } from '@/config/items';
import type { FacilityId } from '@/engine';

export type ItemPhotoSource = NonNullable<ImageProps['source']>;

export const FACILITY_PHOTOS: Readonly<Record<FacilityId, ItemPhotoSource>> = {
  garage: require('../../../assets/images/items/facility_garage.jpg') as ItemPhotoSource,
  hangar: require('../../../assets/images/items/facility_hangar.jpg') as ItemPhotoSource,
  harbor: require('../../../assets/images/items/facility_harbor.jpg') as ItemPhotoSource,
};

export const VEHICLE_PHOTOS = {
  car_golfino: require('../../../assets/images/items/car_golfino.jpg') as ItemPhotoSource,
  car_corollaire: require('../../../assets/images/items/car_corollaire.jpg') as ItemPhotoSource,
  car_dmw_m4: require('../../../assets/images/items/car_dmw_m4.jpg') as ItemPhotoSource,
  car_porsha_911: require('../../../assets/images/items/car_porsha_911.jpg') as ItemPhotoSource,
  car_ferari_488: require('../../../assets/images/items/car_ferari_488.jpg') as ItemPhotoSource,
  car_lamborini: require('../../../assets/images/items/car_lamborini.jpg') as ItemPhotoSource,
  car_rolce_phantom: require('../../../assets/images/items/car_rolce_phantom.jpg') as ItemPhotoSource,
  car_bugati: require('../../../assets/images/items/car_bugati.jpg') as ItemPhotoSource,
  air_cesna: require('../../../assets/images/items/air_cesna.jpg') as ItemPhotoSource,
  air_pilato: require('../../../assets/images/items/air_pilato.jpg') as ItemPhotoSource,
  air_learjetta: require('../../../assets/images/items/air_learjetta.jpg') as ItemPhotoSource,
  air_gulfstreamo: require('../../../assets/images/items/air_gulfstreamo.jpg') as ItemPhotoSource,
  air_boing_vip: require('../../../assets/images/items/air_boing_vip.jpg') as ItemPhotoSource,
  yacht_baylinera: require('../../../assets/images/items/yacht_baylinera.jpg') as ItemPhotoSource,
  yacht_sunseeka: require('../../../assets/images/items/yacht_sunseeka.jpg') as ItemPhotoSource,
  yacht_azimuta: require('../../../assets/images/items/yacht_azimuta.jpg') as ItemPhotoSource,
  yacht_lurssena: require('../../../assets/images/items/yacht_lurssena.jpg') as ItemPhotoSource,
} as const satisfies Readonly<Record<string, ItemPhotoSource>>;

export const COLLECTION_ITEM_PHOTOS = {
  coin_silver_mint: require('../../../assets/images/items/coin_silver_mint.jpg') as ItemPhotoSource,
  coin_imperial_ducat: require('../../../assets/images/items/coin_imperial_ducat.jpg') as ItemPhotoSource,
  coin_sovereign_1887: require('../../../assets/images/items/coin_sovereign_1887.jpg') as ItemPhotoSource,
  coin_double_eagle: require('../../../assets/images/items/coin_double_eagle.jpg') as ItemPhotoSource,
  art_harbor_sketch: require('../../../assets/images/items/art_harbor_sketch.jpg') as ItemPhotoSource,
  art_venetian_sunset: require('../../../assets/images/items/art_venetian_sunset.jpg') as ItemPhotoSource,
  art_monarch_portrait: require('../../../assets/images/items/art_monarch_portrait.jpg') as ItemPhotoSource,
  art_starry_metropolis: require('../../../assets/images/items/art_starry_metropolis.jpg') as ItemPhotoSource,
  retro_citron_2cv: require('../../../assets/images/items/retro_citron_2cv.jpg') as ItemPhotoSource,
  retro_mustango_67: require('../../../assets/images/items/retro_mustango_67.jpg') as ItemPhotoSource,
  retro_merceda_300sl: require('../../../assets/images/items/retro_merceda_300sl.jpg') as ItemPhotoSource,
  retro_ferari_250gto: require('../../../assets/images/items/retro_ferari_250gto.jpg') as ItemPhotoSource,
  jewel_chronograph: require('../../../assets/images/items/jewel_chronograph.jpg') as ItemPhotoSource,
  jewel_emerald_tiara: require('../../../assets/images/items/jewel_emerald_tiara.jpg') as ItemPhotoSource,
  jewel_royal_sapphire: require('../../../assets/images/items/jewel_royal_sapphire.jpg') as ItemPhotoSource,
  jewel_crown_diamond: require('../../../assets/images/items/jewel_crown_diamond.jpg') as ItemPhotoSource,
  island_coral_cay: require('../../../assets/images/items/island_coral_cay.jpg') as ItemPhotoSource,
  island_azure_atoll: require('../../../assets/images/items/island_azure_atoll.jpg') as ItemPhotoSource,
  island_emerald_isle: require('../../../assets/images/items/island_emerald_isle.jpg') as ItemPhotoSource,
} as const satisfies Readonly<Record<string, ItemPhotoSource>>;

export const COLLECTION_CATEGORY_PHOTOS: Readonly<Record<CollectionCategoryId, ItemPhotoSource>> = {
  coins: COLLECTION_ITEM_PHOTOS.coin_double_eagle,
  paintings: COLLECTION_ITEM_PHOTOS.art_venetian_sunset,
  retro_cars: COLLECTION_ITEM_PHOTOS.retro_merceda_300sl,
  jewelry: COLLECTION_ITEM_PHOTOS.jewel_crown_diamond,
  islands: COLLECTION_ITEM_PHOTOS.island_azure_atoll,
};

export const TAXI_CAR_PHOTOS: Readonly<Record<string, ItemPhotoSource>> = {
  taxi_compact: VEHICLE_PHOTOS.car_golfino,
  taxi_sedan: VEHICLE_PHOTOS.car_corollaire,
  taxi_electric: VEHICLE_PHOTOS.car_dmw_m4,
  taxi_vip: VEHICLE_PHOTOS.car_rolce_phantom,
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

export function getTaxiCarPhoto(modelId: string): ItemPhotoSource {
  return (TAXI_CAR_PHOTOS as Readonly<Record<string, ItemPhotoSource>>)[modelId] ?? VEHICLE_PHOTOS.car_golfino;
}
