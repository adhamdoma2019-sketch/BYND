import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

import en from './en.json';
import ar from './ar.json';
import { arabicCountsProcessor } from '../utils/arabicCount.js';
import { titleCaseResources } from '../utils/titleCase.js';

i18n
  .use(LanguageDetector) // auto-detects browser language
  .use(initReactI18next)
  .use(arabicCountsProcessor) // Arabic counted nouns: 2 قطعتين / 3 قطع / 11 قطعة (src/utils/arabicCount.js)
  .init({
    resources: {
      // every fixed English text in Title Case (src/utils/titleCase.js); the Arabic text is used as written
      en: { translation: titleCaseResources(en) },
      ar: { translation: ar },
    },
    fallbackLng: 'en',
    postProcess: ['arabicCounts'],
    supportedLngs: ['en', 'ar'],
    detection: {
      // Check localStorage first (user's manual toggle), then browser setting.
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
      lookupLocalStorage: 'shopAppLanguage',
    },
    interpolation: {
      escapeValue: false,
    },
  });

export default i18n;
