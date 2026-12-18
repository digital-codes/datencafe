<template>
  <div class="shell" :class="route.name === 'PrintPage' ? 'print' : 'screen'">
    <MainMenu
      v-if="route.name !== 'PrintPage'"
      :open="menuOpen"
      @update:open="menuOpen = $event"
    />
    <div class="main-pane">
      <TitleBar2
        v-if="route.name !== 'PrintPage'"
        :menu-open="menuOpen"
        @toggle-menu="menuOpen = !menuOpen"
      />
      <main id="main-content" class="page-host">
        <!-- keep workspace state (flow nodes, charts, map) alive across the
             pdf/print round-trip and navigation -->
        <router-view v-slot="{ Component }">
          <keep-alive include="WorkPage">
            <component :is="Component" />
          </keep-alive>
        </router-view>
      </main>
    </div>
    <!-- teleport target for ALL popover content (set via the Vuestic
         components.VaDropdown.teleport default; styles + rationale in
         theme.css z-index ladder) -->
    <div id="va-popover-layer"></div>
  </div>
</template>

<script setup lang="ts">
import { ref, provide, onMounted } from "vue";
import { useRoute } from "vue-router";
import router from "@/router";
import { PreFixes } from "@/services/GlobalDefs";
import { UserStore, Modes } from "@/services/UserStore";
import { applyDark, initMobilePanes } from "@/services/theme";
import MainMenu from "@/components/MainMenu.vue";
import TitleBar2 from "@/components/TitleBar2.vue";

const userStore = UserStore();

const route = useRoute();
const menuOpen = ref(false);

provide('prerelease', false)

// do not track ...
onMounted(async () => {
  console.log("DNT:", navigator.doNotTrack);
  await userStore.clear();
  await userStore.setLang(userStore.getLang());
  await checkLSToken();
  const mediaQueryObj = window.matchMedia("(prefers-color-scheme: dark)");
  if (mediaQueryObj.matches) {
    console.log("Dark");
    await userStore.setDark(Modes.Dark);
    applyDark(true);
  } else if (userStore.getDark() === Modes.Dark) {
    applyDark(true);
  }
});

// check if we have a token in localstorage for this domain
const checkLSToken = async () => {
  try {
    const tok = await localStorage.getItem(PreFixes.LSTOKPREFIX);
    const key = await localStorage.getItem(PreFixes.LSKEYPREFIX);
    const loc = await localStorage.getItem(PreFixes.LSLOCPREFIX);
    if (tok === null || key === null || loc === null) {
      console.log("LS empty");
      return;
    }
    const current = window.location.hostname;
    if (current !== loc) {
      console.log("LS wrong");
      await userStore.setToken(""); // clear
      return;
    }
    await userStore.setToken(tok, key);
    console.log("Token set");
  } catch (e) {
    console.log("LS error", e);
    await userStore.setToken(""); // clear
    return;
  }
};

// swipe navigation (replaces the Ionic gesture controller)
let startX = 0;
let startY = 0;
let startTime = 0;
const debounce = ref(false);

const onTouchStart = (event: TouchEvent) => {
  const touch = event.touches[0];
  if (!touch) return;
  startX = touch.clientX;
  startY = touch.clientY;
  startTime = Date.now();
};

const navTargets = () => {
  let left = "";
  let right = "";
  switch (route.name) {
    case "Info":
      left = "";
      right = "Data";
      break;
    case "Data":
      left = "Info";
      right = "Stories";
      break;
    case "Stories":
      left = "Data";
      right = "Instructions";
      break;
    case "Instructions":
      left = "Data";
      right = "Workspace";
      break;
    case "Workspace":
      // check position here
      if (startY < 100) {
        left = "Instructions";
        right = "Advanced";
      } else {
        console.log("ignore");
      }
      break;
    case "Advanced":
      left = "Workspace";
      right = "Login";
      break;
    case "Login":
      left = "Advanced";
      right = "";
      break;
    default:
      break;
  }
  return { left, right };
};

const onTouchEnd = (event: TouchEvent) => {
  const touch = event.changedTouches[0];
  if (!touch) return;
  const dt = Date.now() - startTime;
  const dx = touch.clientX - startX;
  const dy = touch.clientY - startY;
  const velocityX = dt > 0 ? dx / dt : 0;
  if (dt > 400 || Math.abs(dx) < 60 || Math.abs(dy) > 50) return;

  if (debounce.value) return;
  debounce.value = true;
  setTimeout(() => {
    debounce.value = false;
  }, 250);

  const targets = navTargets();
  if (velocityX > 0.8 && targets.left) {
    router.push({ name: targets.left });
  }
  if (velocityX < -0.8 && targets.right) {
    router.push({ name: targets.right });
  }
};

onMounted(() => {
  initMobilePanes();
  const el = document.getElementById("main-content");
  if (el) {
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
  }
  const appId = userStore.getAppId();
  console.log("ID:", appId);
});
</script>

<style>
@media only print {
  article {
    page-break-after: always;
  }
}

@media only print {
  @page {
    size: A4 portrait;
  }
  .shell.print {
    color: #000;
    background: #fff;
  }
  .shell.print h2 {
    page-break-before: always;
  }
}
</style>

<style scoped>
.shell {
  display: flex;
  min-height: 100vh;
  background-color: var(--dc-bg);
  color: var(--dc-text);
}

.shell.print {
  display: block;
}

.main-pane {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  min-width: 0;
  /* fix height 
  min-height: 100vh;
  */
  height: 100vh;
}

.page-host {
  flex: 1 1 auto;
  overflow-y: auto;
  overflow-x: hidden;
}
</style>

<style>
/* mobile pane stacking: media query (modern path) AND the JS-set attribute
   (old iOS path — media blocks were observed dead there). The attribute
   rules force the exact same overlay layout the media block defines. */
@media only screen and (max-width: 996px) {
  .columns {
    flex-direction: column !important;
    position: relative !important;
    min-height: 0;
    overflow: hidden;
  }
  .flowArea, .chartArea {
    position: absolute !important;
    top: 0;
    left: 0;
    width: 100% !important;
    max-width: 100% !important;
  }
  .flowArea { z-index: 2; }
  .chartArea { z-index: 3; }
  .chartArea.covered { z-index: 1; }
}

body[data-mobile-panes='1'] .columns {
  flex-direction: column !important;
  position: relative !important;
  min-height: 0;
  overflow: hidden;
}
body[data-mobile-panes='1'] .flowArea,
body[data-mobile-panes='1'] .chartArea {
  position: absolute !important;
  top: 0;
  left: 0;
  width: 100% !important;
  max-width: 100% !important;
}
body[data-mobile-panes='1'] .flowArea { z-index: 2; }
body[data-mobile-panes='1'] .chartArea { z-index: 3; }
body[data-mobile-panes='1'] .chartArea.covered { z-index: 1; }
</style>
