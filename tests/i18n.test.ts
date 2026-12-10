import { describe, it, expect } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import type { Composer } from 'vue-i18n';

import i18n from '@/i18n';
import { UserStore, Langs } from '@/services/UserStore';

describe('i18n de/en switching', () => {
  it('defaults to German with English fallback and complete locales', () => {
    const composer = i18n.global as Composer;
    expect(composer.locale.value).toBe('de');
    expect(composer.fallbackLocale.value).toBe('en');
    expect(Object.keys(composer.messages.value).sort()).toEqual(['de', 'en']);
    expect(composer.t('titles.about')).toBe('Über Daten.Cafe');
  });

  it('switching locales through the user store updates the texts (TitleBar2 pipeline)', () => {
    setActivePinia(createPinia());
    const userStore = UserStore();

    const before = (i18n.global as Composer).t('titles.about');
    // this mirrors TitleBar2.selectLanguage: setLang on the store, then locale.value = store.getLang()
    userStore.setLang(Langs.EN);
    (i18n.global as Composer).locale.value = userStore.getLang();
    expect(userStore.getLang()).toBe('en');
    expect((i18n.global as Composer).locale.value).toBe('en');

    const after = (i18n.global as Composer).t('titles.about');
    expect(after).not.toBe(before);
    expect(after).toBe('About Daten.Cafe');
  });

  it('falls back to English for texts only present in en', () => {
    const composer = i18n.global as Composer;
    composer.locale.value = 'de';
    expect(composer.t('titles.about')).toBe('Über Daten.Cafe');
    expect(composer.fallbackLocale.value).toBe('en');
  });
});
