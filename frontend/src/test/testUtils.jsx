import i18next from 'i18next';
import { createElement } from 'react';
import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { TestProviders } from './testProviders';

const resources = {
  en: { translation: { task00: { ready: 'Test foundation ready' } } },
  fr: { translation: { task00: { ready: 'Infrastructure de test prête' } } },
  ar: { translation: { task00: { ready: 'بنية الاختبار جاهزة' } } },
};

export const createTestI18n = async (language = 'en') => {
  const instance = i18next.createInstance();
  await instance.init({
    lng: language,
    fallbackLng: 'en',
    resources,
    interpolation: { escapeValue: false },
  });
  return instance;
};

export const renderProviders = async (ui, { language = 'en' } = {}) => {
  const i18n = await createTestI18n(language);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    createElement(
      TestProviders,
      { i18n, queryClient, language },
      ui
    )
  );
};
