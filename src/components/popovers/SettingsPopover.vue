<template>
  <div class="dc-pad settingsPop">
    <p>{{ $t("flow.settings.header") }}</p>
    <div>
      <span class="headtext" :style="{ color: conscolor === 'danger' ? 'var(--dc-danger)' : 'var(--dc-primary)' }">{{ $t("flow.settings.consent") }}</span>
      <div class="itemrow">
        <span>{{ $t("no") }}</span>
        <va-switch v-model="consent" />
        <span>{{ $t("yes") }}</span>
        <span class="dc-note">{{ $t("flow.settings.gdpr")}}</span>
      </div>
      <span class="headtext">{{ $t("flow.settings.fullsize") }}</span>
      <div class="itemrow">
        <span>{{ $t("no") }}</span>
        <va-switch v-model="fullsize" />
        <span>{{ $t("yes") }}</span>
      </div>
      <span class="headtext">{{ $t("flow.settings.expert") }}</span>
      <div class="itemrow">
        <span>{{ $t("no") }}</span>
        <va-switch v-model="expert" />
        <span>{{ $t("yes") }}</span>
      </div>
      <va-button @click="close">{{$t("flow.cfg.close")}}</va-button>
    </div>
  </div>
</template>

<script lang="ts" setup>
/**
 * handles multiple options
 * returns single item on update  
 * teminates on close (no data)
 * 
 */ 
import { ref, onMounted, computed } from "vue"

import eventBus from '@/services/eventBus';

import { UserStore, UserInfo } from '@/services/UserStore'
const userStore = UserStore();

import { useI18n } from 'vue-i18n'
const { t, locale } = useI18n({ useScope: 'global' })


const props = defineProps({
  signal: String,
  open: { type: Boolean, default: true },
})

const emit = defineEmits<{ (e: "dismiss", payload?: unknown): void }>()

const conscolor = computed(() => { return consent.value ? "danger" : "primary"})

const fullsize = ref()
const consent = ref()
const expert = ref()


onMounted(async () => {
  // load from store
  consent.value = await userStore.getConsent()
  fullsize.value = await userStore.getFullsize()
  expert.value = await userStore.getExpert()
})

const close = async () => {
  await userStore.setConsent(consent.value)
  await userStore.setFullsize(fullsize.value)
  await userStore.setExpert(expert.value)
  await eventBus.emit(props.signal!, {"id":"close"});
  emit("dismiss", {"id":"close"});
}

</script>

<style scoped>
.dc-pad {
  padding: 1rem;
}

.dc-note {
  color: var(--dc-text-soft);
  font-size: 90%;
}

.headtext {
  display: block;
  color: var(--dc-primary);
}

.itemrow {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0.75rem;
  border-radius: 4px;
}

.itemrow:hover {
  background-color: var(--dc-bg-alt);
}

.settingsPop {
  margin: 5px;
  min-width: 300px;
  max-height: calc(80vh - var(--dc-popover-inset));
  max-width: calc(100vw - 20px);
  overflow-y: auto;
}

</style>
