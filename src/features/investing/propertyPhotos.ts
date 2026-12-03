import type { ImageProps } from 'expo-image';

export type PropertyPhotoSource = NonNullable<ImageProps['source']>;

export const PROPERTY_PHOTOS: Readonly<Record<string, PropertyPhotoSource>> = {
  re_lisbon_studio: require('../../../assets/images/properties/re_lisbon_studio.jpg') as PropertyPhotoSource,
  re_madrid_loft: require('../../../assets/images/properties/re_madrid_loft.jpg') as PropertyPhotoSource,
  re_berlin_office: require('../../../assets/images/properties/re_berlin_office.jpg') as PropertyPhotoSource,
  re_miami_villa: require('../../../assets/images/properties/re_miami_villa.jpg') as PropertyPhotoSource,
  re_london_townhouse: require('../../../assets/images/properties/re_london_townhouse.jpg') as PropertyPhotoSource,
  re_tokyo_mall: require('../../../assets/images/properties/re_tokyo_mall.jpg') as PropertyPhotoSource,
  re_nyc_penthouse: require('../../../assets/images/properties/re_nyc_penthouse.jpg') as PropertyPhotoSource,
  re_singapore_hub: require('../../../assets/images/properties/re_singapore_hub.jpg') as PropertyPhotoSource,
  re_monaco_tower: require('../../../assets/images/properties/re_monaco_tower.jpg') as PropertyPhotoSource,
  re_dubai_resort: require('../../../assets/images/properties/re_dubai_resort.jpg') as PropertyPhotoSource,
};

export const REAL_ESTATE_BANNERS: {
  readonly market: PropertyPhotoSource;
  readonly myProperty: PropertyPhotoSource;
} = {
  market: require('../../../assets/images/properties/banner_market.jpg') as PropertyPhotoSource,
  myProperty: require('../../../assets/images/properties/banner_my_property.jpg') as PropertyPhotoSource,
};

export function getPropertyPhoto(propertyId: string): PropertyPhotoSource {
  return PROPERTY_PHOTOS[propertyId] ?? REAL_ESTATE_BANNERS.myProperty;
}
