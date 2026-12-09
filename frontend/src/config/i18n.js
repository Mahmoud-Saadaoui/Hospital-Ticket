import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

// Import translations
import ar from '../locales/ar.json';
import fr from '../locales/fr.json';
import en from '../locales/en.json';

const resources = {
  ar: { translation: ar },
  en: { translation: en },
  fr: { translation: fr },
};

export const SUPPORTED_LANGUAGES = ['fr', 'en', 'ar'];
// Written only when the visitor picks a language themselves (chooseLanguage).
export const LANGUAGE_STORAGE_KEY = 'i18nextLng';

const readStoredLanguage = () => {
  try {
    const stored = globalThis.localStorage?.getItem(LANGUAGE_STORAGE_KEY);
    const code = stored?.split('-')[0];
    return SUPPORTED_LANGUAGES.includes(code) ? code : null;
  } catch {
    return null;
  }
};

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'en',

    interpolation: {
      escapeValue: false, // React already escapes values
    },

    // T27: a stored choice wins; otherwise the clinic default language applies
    // (applyClinicDefaultLanguage), not the browser language. Nothing is cached
    // automatically, so a later change of the clinic default reaches visitors
    // who never picked a language.
    detection: {
      order: ['localStorage'],
      lookupLocalStorage: LANGUAGE_STORAGE_KEY,
      caches: [],
    },
  });

// The visitor's explicit choice (header language menu); remembered.
export const chooseLanguage = (language, instance = i18n) => {
  try {
    globalThis.localStorage?.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Private mode: the choice lasts for this page only.
  }
  return instance.changeLanguage(language);
};

// Called once the public clinic settings are known (hooks/useClinic.js).
export const applyClinicDefaultLanguage = (language, instance = i18n) => {
  if (!SUPPORTED_LANGUAGES.includes(language) || readStoredLanguage()) return;
  if ((instance.resolvedLanguage || instance.language) !== language) {
    instance.changeLanguage(language);
  }
};

export default i18n;
