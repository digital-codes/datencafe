<template>
  <div class="popcontent">
    <va-accordion>
      <va-collapse :header='$t("flow.select.grpsource")'>
        <ul class="list">
          <li class="item" v-for="p in optionsFor('source')" :key="p.o.type">
            <div class="row" v-if="visible(p.o)">
              <button
                type="button"
                class="tile"
                :class="{ checked: chk[p.i] }"
                :disabled="(p.o.consent && !consentOk)"
                :aria-pressed="!!chk[p.i]"
                :aria-label="nodeItem(p.o.type, 'label')"
                @click="toggle(p.i, p.o)"
              >
                <img :alt='p.o.type' :src="p.o.thumb" />
                <span class="checkmark">
                  <font-awesome-icon aria-hidden="true" :icon="['fas', 'circle-check']" />
                </span>
              </button>
              <span class="label hide-sm-down">
                {{ nodeItem(p.o.type,"label") }}
              </span>
              <span class="dc-note tooltip hide-sm-down">
                {{ nodeItem(p.o.type,"info") }}
              </span>
            </div>
          </li>
        </ul>
      </va-collapse>
      <va-collapse :header='$t("flow.select.grpprocessing")'>
        <ul class="list">
          <li class="item" v-for="p in optionsFor('processing')" :key="p.o.type">
            <div class="row" v-if="visible(p.o)">
              <button
                type="button"
                class="tile"
                :class="{ checked: chk[p.i] }"
                :disabled="(p.o.consent && !consentOk)"
                :aria-pressed="!!chk[p.i]"
                :aria-label="nodeItem(p.o.type, 'label')"
                @click="toggle(p.i, p.o)"
              >
                <img :alt='p.o.type' :src="p.o.thumb" />
                <span class="checkmark">
                  <font-awesome-icon aria-hidden="true" :icon="['fas', 'circle-check']" />
                </span>
              </button>
              <span class="label hide-sm-down">
                {{ nodeItem(p.o.type,"label") }}
              </span>
              <span class="dc-note tooltip hide-sm-down">
                {{ nodeItem(p.o.type,"info") }}
              </span>
            </div>
          </li>
        </ul>
      </va-collapse>
      <va-collapse :header='$t("flow.select.grpdisplay")'>
        <ul class="list">
          <li class="item" v-for="p in optionsFor('display')" :key="p.o.type">
            <div class="row" v-if="visible(p.o)">
              <button
                type="button"
                class="tile"
                :class="{ checked: chk[p.i] }"
                :disabled="(p.o.consent && !consentOk)"
                :aria-pressed="!!chk[p.i]"
                :aria-label="nodeItem(p.o.type, 'label')"
                @click="toggle(p.i, p.o)"
              >
                <img :alt='p.o.type' :src="p.o.thumb" />
                <span class="checkmark">
                  <font-awesome-icon aria-hidden="true" :icon="['fas', 'circle-check']" />
                </span>
              </button>
              <span class="label hide-sm-down">
                {{ nodeItem(p.o.type,"label") }}
              </span>
              <span class="dc-note tooltip hide-sm-down">
                {{ nodeItem(p.o.type,"info") }}
              </span>
            </div>
          </li>
        </ul>
      </va-collapse>
    </va-accordion>
  </div>
</template>

<script lang="ts" setup>
import { ref, onMounted } from "vue"
import { UserStore, UserInfo } from '@/services/UserStore'
const userStore = UserStore();

import eventBus from '@/services/eventBus';

const props = defineProps({
  msg: String,
  signal: String,
})

const emit = defineEmits<{ (e: "dismiss", payload?: unknown): void }>()

import { useI18n } from 'vue-i18n'
const { t, locale } = useI18n({ useScope: 'global' })

import nodeTypes from "@/assets/nodes/nodeTypes.json"

type NodeDef = {
  icon?: string | null
  thumb?: string
  implemented?: boolean
  group?: string
  consent?: boolean
  expert?: boolean
  [key: string]: unknown
}

type NodeOption = {
  type: string
  icon: unknown
  thumb?: string
  implemented?: boolean
  group?: string
  consent?: boolean
  expert?: boolean
}

const nodeTypeDefs = nodeTypes as unknown as Record<string, NodeDef>

const nodeItem = (type: string, id: string): string => {
  const defs = nodeTypes as unknown as Record<string, Record<string, Record<string, string>>>
  const text: string = defs[type][locale.value][id]
  return text
}

const options = ref<NodeOption[]>([])
const chk = ref<boolean[]>([])

const visible = (o: NodeOption): boolean => {
  return Boolean(o.implemented && (!o.expert || expertMode.value))
}

type OptionIndex = { o: NodeOption; i: number }
const optionsFor = (group: string): OptionIndex[] => {
  return options.value
    .map((o: NodeOption, i: number) => ({ o, i }))
    .filter((p: OptionIndex) => p.o.group === group && visible(p.o))
}

/* the whole thumbnail tile acts as the checkbox: clicking toggles the
   state, selecting a node additionally emits the pipeline signal */
const toggle = async (n: number, p: NodeOption) => {
  chk.value[n] = !chk.value[n]
  console.log("toggled:", n, p.type, chk.value[n])
  if (chk.value[n]) {
    console.log('signal', props.signal)
    await eventBus.emit(props.signal!, p.type)
  }
}

const consentOk = ref(false)
const expertMode = ref(true)

onMounted(async () => {
  consentOk.value = await userStore.getConsent()
  expertMode.value = await userStore.getExpert()
  Object.keys(nodeTypeDefs).forEach((e,i) => {
    chk.value[i] = false
    options.value[i] = {
      type: e, 
      icon: nodeTypeDefs[e].icon, 
      thumb:nodeTypeDefs[e].thumb,
      implemented:nodeTypeDefs[e].implemented,
      group:nodeTypeDefs[e].group,
      consent:nodeTypeDefs[e].consent,
      expert:nodeTypeDefs[e].expert
     }
  })
})

</script>

<style scoped>
.popcontent {
  width: fit-content;
}

.item {
  position: relative;
  overflow: hidden;
}

.row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0.75rem;
  border-radius: 4px;
}

.row:hover {
  background-color: var(--dc-bg-alt);
}

/* the 48px thumbnail tile doubles as the checkbox */
.tile {
  position: relative;
  width: 48px;
  height: 48px;
  flex: 0 0 48px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 4px;
  background: #fff;
  cursor: pointer;
}

.tile img {
  width: 48px;
  height: 48px;
  object-fit: contain;
  display: block;
}

.tile:focus-visible {
  outline: 2px solid var(--dc-primary);
}

.tile.checked {
  border-color: var(--dc-primary);
  box-shadow: 0 0 0 1px var(--dc-primary);
}

.tile.checked img {
  opacity: 1;
}

.tile:disabled {
  cursor: default;
  opacity: 0.5;
}

.checkmark {
  position: absolute;
  top: -6px;
  right: -6px;
  display: none;
  color: var(--dc-primary);
  background: var(--dc-surface);
  border-radius: 50%;
  line-height: 1;
}

.tile.checked .checkmark {
  display: block;
}

.row :deep(.va-checkbox) {
  background: var(--dc-surface);
}

.label {
  flex: 1 1 auto;
  min-width: 6rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* hover note overlays the label area only — the tile stays visible
   (checkbox row: .75rem padding + 48px tile + .5rem gap) */
.tooltip {
  visibility: hidden;
  position: absolute;
  left: calc(0.75rem + 48px + 0.5rem);
  right: 0;
  top: 0;
  height: 100%;
  color: var(--dc-primary);
  background-color: var(--dc-bg-alt);
  font-size: 90%;
  pointer-events: none;
  z-index: 2;
  overflow-wrap: break-word;
  word-break: break-word;
}

body.dark .tooltip {
  color: var(--dc-success);
}

.item:hover .tooltip {
  visibility: visible;
}

.list {
  max-height: 200px;
  width:100%;
  overflow-y: scroll;
  min-width: 14rem;
  margin:0;
  padding:0;
  list-style:none;
}
</style>
