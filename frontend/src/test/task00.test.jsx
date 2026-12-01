import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderProviders } from './testUtils';
import { TestMessage } from './testProviders';

describe('TASK-00 frontend test providers', () => {
  it.each([
    ['en', 'Test foundation ready', 'ltr'],
    ['fr', 'Infrastructure de test prête', 'ltr'],
    ['ar', 'بنية الاختبار جاهزة', 'rtl'],
  ])('renders translated content and direction for %s', async (language, text, direction) => {
    await renderProviders(<TestMessage />, { language });

    expect(screen.getByText(text)).toBeInTheDocument();
    expect(document.documentElement.lang).toBe(language);
    expect(document.documentElement.dir).toBe(direction);
  });
});
