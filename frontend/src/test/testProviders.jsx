import { useEffect } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const DirectionSync = ({ language, children }) => {
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  }, [language]);

  return children;
};

export const TestMessage = () => {
  const { t } = useTranslation();
  return <p>{t('task00.ready')}</p>;
};

export const TestProviders = ({ i18n, queryClient, language, children }) => (
  <I18nextProvider i18n={i18n}>
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <DirectionSync language={language}>{children}</DirectionSync>
      </MemoryRouter>
    </QueryClientProvider>
  </I18nextProvider>
);
