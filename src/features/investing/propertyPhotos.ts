import type { ImageProps } from 'expo-image';

export type PropertyPhotoSource = NonNullable<ImageProps['source']>;

export const PROPERTY_PHOTOS: Readonly<Record<string, PropertyPhotoSource>> = {
  re_lisbon_studio: require('../../../assets/images/properties/re_lisbon_studio.webp') as PropertyPhotoSource,
  re_madrid_loft: require('../../../assets/images/properties/re_madrid_loft.webp') as PropertyPhotoSource,
  re_berlin_office: require('../../../assets/images/properties/re_berlin_office.webp') as PropertyPhotoSource,
  re_miami_villa: require('../../../assets/images/properties/re_miami_villa.webp') as PropertyPhotoSource,
  re_london_townhouse: require('../../../assets/images/properties/re_london_townhouse.webp') as PropertyPhotoSource,
  re_tokyo_mall: require('../../../assets/images/properties/re_tokyo_mall.webp') as PropertyPhotoSource,
  re_nyc_penthouse: require('../../../assets/images/properties/re_nyc_penthouse.webp') as PropertyPhotoSource,
  re_singapore_hub: require('../../../assets/images/properties/re_singapore_hub.webp') as PropertyPhotoSource,
  re_monaco_tower: require('../../../assets/images/properties/re_monaco_tower.webp') as PropertyPhotoSource,
  re_dubai_resort: require('../../../assets/images/properties/re_dubai_resort.webp') as PropertyPhotoSource,
};

export const REAL_ESTATE_BANNERS: {
  readonly market: PropertyPhotoSource;
  readonly myProperty: PropertyPhotoSource;
} = {
  market: require('../../../assets/images/properties/banner_market.webp') as PropertyPhotoSource,
  myProperty: require('../../../assets/images/properties/banner_my_property.webp') as PropertyPhotoSource,
};

export function getPropertyPhoto(propertyId: string): PropertyPhotoSource {
  return PROPERTY_PHOTOS[propertyId] ?? REAL_ESTATE_BANNERS.myProperty;
}
