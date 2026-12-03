import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from './en.json';
import es from './es.json';

export const SUPPORTED_LANGUAGES = ['en', 'es'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

function resolveInitialLanguage(): SupportedLanguage {
  const primaryLocale = getLocales()[0];
  const code = primaryLocale?.languageCode?.toLowerCase();
  if (code === 'es') {
    return 'es';
  }
  return 'en';
}

export function initI18n(): typeof i18n {
  if (!i18n.isInitialized) {
    // eslint-disable-next-line import/no-named-as-default-member
    void i18n.use(initReactI18next).init({
      resources: {
        en: { translation: en },
        es: { translation: es },
      },
      lng: resolveInitialLanguage(),
      fallbackLng: 'en',
      interpolation: {
        escapeValue: false,
      },
    });
  }
  return i18n;
}

export default i18n;
