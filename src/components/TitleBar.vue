<template>
  <div class="swipeWrap" ref="swipe">
    <header>
      <div class="titlebar">
        <va-button preset="secondary" aria-label="menu" @click="emit('open-menu')">
          <font-awesome-icon :icon="['fas', 'bars']" />
        </va-button>

        <div class="title">
          <span
            class="thumb logo"
            role="link"
            tabindex="0"
            @click="goHome"
            @keydown.enter="goHome"
          >
            <img alt="Daten.Cafe Logo" src="/img/logo/datencafe.svg" />
          </span>
          <div>
            <span class="headline hide-sm-down">Daten.Cafe</span>
            <span class="version hide-sm-down">{{ Version }}</span>
            <span>
              <font-awesome-icon
                class="hide-sm-down"
                :icon="routeInfo.thumb"
                size="1x"
              />
            </span>
          </div>
        </div>

        <div class="tb-actions">
          <va-button preset="secondary" aria-label="mode" @click="changeMode">
            <font-awesome-icon
              :icon="isDark ? ['fas', 'sun'] : ['fas', 'moon']"
              size="1x"
              class="modeLbl"
            />
          </va-button>
        </div>

        <div class="tb-actions">
          <font-awesome-icon :icon="['fas', 'globe']" size="xl" />
          <va-select
            v-model="language"
            :options="availableLocales"
            :placeholder="String(language)"
            class="langsel"
            @update:model-value="selectLanguage"
          />
        </div>

        <div class="tb-actions lastItem">
          <va-dropdown v-model="userOpen" placement="bottom-end">
            <template #anchor>
              <va-button preset="secondary" :aria-label="userText">
                <font-awesome-icon
                  :icon="hasToken ? ['fas', 'user'] : ['fas', 'user-slash']"
                  :class="hasToken ? 'tok' : 'notok'"
                />
              </va-button>
            </template>
            <AccountPopover
              signal="pop"
              :message="userText"
              @dismiss="userOpen = false"
            />
          </va-dropdown>
        </div>
      </div>
      <div class="toolbar-secondary hide-sm-up">
        <div class="smallheader">
          <span class="headline-secondary">Daten.Cafe </span>
          <span>
            <font-awesome-icon :icon="routeInfo.thumb" size="sm" />
          </span>
        </div>
      </div>
    </header>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onBeforeMount } from "vue";

const emit = defineEmits<{ (e: "open-menu"): void }>();

// stores
import { Modes, UserStore, Langs } from "@/services/UserStore";
import { applyDark } from "@/services/theme";

// user store
const userStore = UserStore();

// https://lokalise.com/blog/vue-i18n/
import { useI18n } from "vue-i18n";
const { locale, availableLocales } = useI18n({ useScope: "global" });

// globals
import { Version } from "@/services/GlobalDefs";
import { Signals } from "../services/GlobalDefs";
// event bus
import eventBus from "@/services/eventBus";

import { useRoute, useRouter } from "vue-router";
const route = useRoute();
const router = useRouter();

const goHome = () => {
  router.push("/");
};

const current = ref<string | symbol>("")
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
    if (route.name == "Workspace") {
      console.log("Send resize");
      eventBus.emit(Signals.RESIZE);
    }
    // check token
    userStore.isTokenValid().then(()=>console.log("token checked"))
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
const props = defineProps({
  title: String,
  thumb: String,
});

// thumbnail refs for popovers
const thumbRef = ref();

const thumb = ref(["fas", "question"]);
// init store on mount

const hasToken = computed(() => {
  return userStore.exists();
});

const userText = computed(() => {
  return hasToken.value ? "tooltip.signedin" : "tooltip.signedout";
});

onBeforeMount(async () => {
  language.value = await userStore.getLang();

  // read mode
  dark.value = userStore.getDark();

  thumb.value = props.thumb === undefined ? thumb.value : ["fas", props.thumb];
  console.log(props, "Icon:", thumb.value);
});

const language = ref(locale.value);

const selectLanguage = () => {
  console.log("L:", language.value);
  userStore.setLang(language.value as Langs);
  locale.value = userStore.getLang();
  console.log("Current lang:", locale.value);
};

// theme switch
const dark = ref(Modes.Dark);
const isDark = computed(() => userStore.getDark() == Modes.Dark);

const changeMode = () => {
  console.log("Change mode, now ", dark.value);
  dark.value = dark.value == Modes.Dark ? Modes.Light : Modes.Dark;
  userStore.setDark(dark.value);
  applyDark(userStore.getDark() == Modes.Dark);
  console.log("Final mode is dark:", isDark.value);
};

const userOpen = ref(false);

import AccountPopover from "@/components/popovers/AccountPopover.vue";
</script>

<style scoped>
.navbar {
  padding-left: 1rem;
  padding-right: 1rem;
}

.titlebar {
  height: 96px;
  display: flex;
  align-items: center;
  padding-left: 1rem;
  padding-right: 1rem;
  background: var(--dc-bg);
  color: var(--dc-text);
}

.tb-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.title {
  padding: 0;
  margin: 0;
  padding-left: 10px;
  margin-left: 10px;
  margin-right: auto;
  display: inline-flex;
  align-items: center;
}

.thumb {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.thumb img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.thumb.logo {
  width: 96px;
  height: 96px;
}

.thumb.logo:hover {
  cursor: pointer;
}

/* sm is 576, md is 768 */
@media only screen and (max-width: 768px) {
  .title {
    padding-left: 0;
    margin-left: 0;
  }

  .thumb.logo {
    width: var(--dc-control-box);
    height: 48px;
  }
}

.hamburger {
  margin: 0;
  padding: 0;
  margin-right: 10px;
  padding-right: 10px;
}
.headline {
  padding: 10px;
  margin: 10px;
  margin-right: 0;
  padding-right: 0;
  font-size: 1.5rem;
  font-weight: 500;
  color: red;
}
.headline-secondary {
  padding: 0px;
  margin: 0px;
  font-size: 1.5rem;
  font-weight: 500;
  color: red;
}
.version {
  padding: 5px;
  margin: 5px;
  font-size: 1rem;
}
/* with with text: 3.5rem */
.modeLbl {
  width: 1.5rem;
}

.langsel {
  width: 96px;
}

.tok {
  color: var(--dc-primary);
}

.notok {
  color: var(--dc-warning);
}

.toolbar-secondary {
  height: 48px;
}
.smallheader {
  text-align: center;
  padding-bottom: 10px;
}

.lastItem {
  margin-right: 1rem;
  margin-left: 1rem;
}
</style>
