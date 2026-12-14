import { describe, it, expect, beforeEach, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createVuestic } from 'vuestic-ui';

import i18n from '@/i18n';
import router from '@/router';
import TitleBar2 from '@/components/TitleBar2.vue';
import { UserStore } from '@/services/UserStore';

const mountTitleBar = async () => {
  const wrapper = mount(TitleBar2, {
    props: { menuOpen: false },
    // mirror app/main.ts: popover content teleports into #va-popover-layer
    global: {
      plugins: [
        createVuestic({
          config: { components: { VaDropdown: { teleport: '#va-popover-layer' } } },
        }),
        i18n,
        router,
      ],
    },
  });
  await flushPromises();
  return wrapper;
};

const openUserMenu = async (wrapper: ReturnType<typeof mount>) => {
  // VaDropdown overrides the anchor's aria-label with its own toggle label
  const anchor = wrapper
    .findAll('button')
    .find((b) => b.attributes('aria-label') === 'vuestic.toggleDropdown');
  await anchor!.trigger('click');
  await flushPromises();
};

// /login is a lazy route chunk — wait for the navigation to settle
const settledRoute = async (): Promise<string> => {
  for (let i = 0; i < 20; i++) {
    await flushPromises();
    await new Promise((r) => setTimeout(r, 10));
    if (router.currentRoute.value.name === 'Login') return 'Login';
  }
  return String(router.currentRoute.value.name);
};

const popButtonLabels = (): string[] =>
  Array.from(document.querySelectorAll('#va-popover-layer .user-pop button')).map(
    (b) => (b as HTMLElement).textContent?.trim() ?? '',
  );

describe('TitleBar2 user menu', () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    localStorage.clear();
    await router.push('/');
    await router.isReady();
  });

  it('logged in: clicking Abmelden clears the token and navigates to /login', async () => {
    const store = UserStore();
    store.token = 'fake-token';
    const wrapper = await mountTitleBar();
    await openUserMenu(wrapper);

    expect(popButtonLabels()).toContain('Abmelden');
    const logoutBtn = document.querySelector<HTMLButtonElement>('#va-popover-layer .user-pop button')!;
    logoutBtn.click();
    await flushPromises();
    await flushPromises();

    expect(UserStore().token).toBe('');
    expect(localStorage.getItem('DCTOK')).toBeNull();
    expect(await settledRoute()).toBe('Login');
  });

  it('logged out: clicking Anmelden navigates to /login', async () => {
    const wrapper = await mountTitleBar();
    await openUserMenu(wrapper);

    expect(popButtonLabels()).toContain('Anmelden');
    const loginBtn = document.querySelector<HTMLButtonElement>('#va-popover-layer .user-pop button')!
    loginBtn.click();
    await flushPromises();

    expect(await settledRoute()).toBe('Login');
  });
});
