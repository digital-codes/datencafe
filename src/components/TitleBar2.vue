<template>
  <header class="titlebar">
    <div class="tb-row">
      <va-button
        class="hamburger"
        preset="secondary"
        aria-label="menu"
        @click="$emit('toggle-menu')"
      >
        <font-awesome-icon :icon="menuOpen ? ['fas', 'xmark'] : ['fas', 'bars']" />
      </va-button>

      <div class="title" role="button" @click="goHome">
        <img class="logo" alt="Daten.Cafe Logo" src="/img/logo/datencafe.svg" />
        <div class="title-text hide-sm-down">
          <span class="headline">Daten.Cafe</span>
          <span class="version">{{ Version }}</span>
          <span>
            <font-awesome-icon :icon="['fas', routeInfo.thumb]" size="1x" />
          </span>
        </div>
      </div>

      <div class="tb-actions">
        <va-button preset="secondary" aria-label="theme" @click="changeMode">
          <font-awesome-icon :icon="isDark ? ['fas', 'sun'] : ['fas', 'moon']" />
        </va-button>

        <!-- legacy title bar order: theme → globe → language selector → user;
             the globe marks the small select as a language control -->
        <font-awesome-icon
          aria-hidden="true"
          :icon="['fas', 'globe']"
          class="lang-globe"
        />
        <va-select
          v-model="language"
          class="lang-select"
          :options="availableLocales"
          :placeholder="String(language)"
          @update:model-value="selectLanguage"
        />

        <va-dropdown v-model="userOpen" placement="bottom-end" :offset="[0, 8]">
          <template #anchor>
            <va-button preset="secondary" :aria-label="userText">
              <font-awesome-icon
                :icon="hasToken ? ['fas', 'user'] : ['fas', 'user-slash']"
                :class="hasToken ? 'tok' : 'notok'"
              />
            </va-button>
          </template>
          <div class="user-pop">
            <p>{{ $t(userText) }}</p>
            <va-button
              v-if="hasToken"
              preset="secondary"
              class="user-action"
              @click="signOut"
            >
              {{ $t("titles.logout") }}
            </va-button>
            <va-button
              v-else
              class="user-action"
              @click="goLogin"
            >
              {{ $t("titles.login") }}
            </va-button>
          </div>
        </va-dropdown>
      </div>
    </div>

    <div class="tb-row secondary hide-sm-up">
      <span class="headline-secondary">Daten.Cafe </span>
      <span>
        <font-awesome-icon :icon="['fas', routeInfo.thumb]" size="sm" />
      </span>
    </div>
  </header>
</template>

<script setup lang="ts">
import { ref, computed, watch, onBeforeMount } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { useColors } from "vuestic-ui";

import { UserStore, Modes, Langs } from "@/services/UserStore";
import { Version } from "@/services/GlobalDefs";
import { Signals } from "@/services/GlobalDefs";
import { applyDark } from "@/services/theme";
import eventBus from "@/services/eventBus";

const userStore = UserStore();
const { locale, availableLocales } = useI18n({ useScope: "global" });
const route = useRoute();
const router = useRouter();

defineProps<{
  menuOpen: boolean;
}>();

defineEmits<{
  (e: "toggle-menu"): void;
}>();

const current = ref<string | symbol>("");
const cnt = ref(0)

watch(
  () => route.name,
  (name) => {
    const old = current.value
    current.value = name ?? ""
    cnt.value++
    console.log(`TB: route is now : ${String(name ?? "")}`);
    console.log("Old:",old,cnt.value)
    language.value = userStore.getLang();
    // trigger resize on workpane
    if (route.name === "Workspace") {
      console.log("Send resize");
      eventBus.emit(Signals.RESIZE);
    }
    // check token
    userStore.isTokenValid().then(() => console.log("token checked"))
  }
);

const routeInfo = computed(() => {
  switch (route.name) {
    case "Info":
      return { title: "titles.about", thumb: "coffee" };
    case "Data":
      return { title: "titles.data", thumb: "book-atlas" };
    case "Stories":
      return { title: "titles.advanced", thumb: "book-open" };
    case "Instructions":
      return { title: "titles.tutorial", thumb: "receipt" };
    case "Advanced":
      return { title: "titles.advanced", thumb: "rocket" };
    case "Workspace":
      return { title: "titles.work.tab", thumb: "wand-magic-sparkles" };
    case "Login":
      return { title: "titles.login", thumb: "user-secret" };
    default:
      return { title: "undefined", thumb: "question" };
  }
});

const goHome = () => {
  if (route.path !== "/") {
    router.push("/");
  }
};

// init store on mount
const hasToken = computed(() => {
  return userStore.exists();
});

const userText = computed(() => {
  return hasToken.value ? "tooltip.signedin" : "tooltip.signedout";
});

const userOpen = ref(false);

const goLogin = () => {
  userOpen.value = false;
  if (route.name !== "Login") {
    router.push("/login");
  }
};

const signOut = () => {
  userOpen.value = false;
  userStore.logout();
  if (route.name !== "Login") {
    router.push("/login");
  }
};

const language = ref<string>(locale.value);

const selectLanguage = () => {
  console.log("L:", language.value);
  userStore.setLang(language.value as Langs);
  locale.value = userStore.getLang();
  console.log("Current lang:", locale.value);
};

// theme switch
const isDark = computed(() => userStore.getDark() === Modes.Dark);

const changeMode = () => {
  const next = !isDark.value;
  console.log("Change mode, now ", next);
  userStore.setDark(next ? Modes.Dark : Modes.Light);
  applyDark(next);
  console.log("Final mode is dark:", next);
};

onBeforeMount(async () => {
  language.value = userStore.getLang();
});
</script>

<style scoped>
.titlebar {
  display: flex;
  flex-direction: column;
  background-color: var(--dc-bg);
  border-bottom: 1px solid var(--dc-border);
}

.tb-row {
  display: flex;
  align-items: center;
  min-height: 64px;
  padding: 0.25rem 0.75rem;
  gap: 0.5rem;
}

.tb-row.secondary {
  min-height: 42px;
  justify-content: center;
  font-size: 1.5rem;
  font-weight: 500;
  color: var(--dc-logo-red);
  border-top: 1px solid var(--dc-border);
  padding-bottom: 0.5rem;
}

.title {
  display: inline-flex;
  align-items: center;
  gap: 0.75rem;
  padding-left: 0.5rem;
  margin-right: auto;
  cursor: pointer;
}

.logo {
  height: var(--dc-control-box);
  width: 48px;
}

.title-text {
  display: inline-flex;
  align-items: baseline;
  gap: 0.5rem;
}

.headline {
  font-size: 1.5rem;
  font-weight: 500;
  color: var(--dc-logo-red);
}

.version {
  font-size: 1rem;
}

.tb-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  /* hug the right edge: paired with .title { margin-right: auto } the
     order color-switch → language → user forms one compact group */
  margin-right: 0.5rem;
}

.tok {
  color: var(--dc-primary);
}

.notok {
  color: var(--dc-warning);
}

.user-pop {
  background-color: var(--dc-surface);
  border: 1px solid var(--dc-border);
  border-radius: 0.25rem;
  padding: 0.5rem 0.75rem;
  box-shadow: 0 0.25rem 0.5rem var(--va-shadow, rgba(0, 0, 0, 0.12));
}

.user-action {
  width: 100%;
  margin-top: 0.5rem;
}

@media only screen and (max-width: 576px) {
  .tb-row {
    gap: 0.25rem;
  }

  .title {
    gap: 0.5rem;
    padding-left: 0.25rem;
  }

  .logo {
    height: 44px;
    width: 44px;
  }
}

/* 320px class: row must not clip — drop the globe glyph (the select shows
   the language), shrink select + paddings */
@media only screen and (max-width: 400px) {
  .tb-row {
    padding: 0.25rem 0.35rem;
    gap: 0.15rem;
    flex-wrap: nowrap;
  }

  .tb-actions {
    margin-right: 0;
    gap: 0.15rem;
  }

  .lang-globe {
    display: none;
  }

  .lang-select {
    width: 3.25rem;
    --va-input-wrapper-min-width: 3.25rem;
  }
}
</style>

<!-- NOT scoped: .lang-select lands on the Vuestic VaSelect root, which does
     not receive this component's data-v scope attribute (the config-transport
     wrapper drops it) — scoped rules would never match, the select renders at
     Vuestic's 250px default width -->
<style>
.lang-select {
  width: 4rem;
  --va-input-wrapper-min-width: 4rem;
}

.lang-globe {
  color: var(--dc-text-soft);
}

.lang-select .va-input-wrapper__field {
  padding-inline: 0.375rem;
}
</style>
