<template>
  <div class="popcontent">
    <va-accordion>
      <va-collapse :header='$t("flow.select.grpsource")'>
        <ul class="list">
          <li class="item" v-for="p in optionsFor('source')" :key="p.o.type">
            <div class="row" v-if="visible(p.o)">
              <span class="thumb">
                <img :alt='p.o.type' :src="p.o.thumb" />
              </span>
              <va-checkbox
                :disabled="(p.o.consent && !consentOk)"
                v-model="chk[p.i]" @update:model-value="clk(p.i, $event)"></va-checkbox>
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
              <span class="thumb">
                <img :alt='p.o.type' :src="p.o.thumb" />
              </span>
              <va-checkbox
                :disabled="(p.o.consent && !consentOk)"
                v-model="chk[p.i]" @update:model-value="clk(p.i, $event)"></va-checkbox>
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
              <span class="thumb">
                <img :alt='p.o.type' :src="p.o.thumb" />
              </span>
              <va-checkbox
                :disabled="(p.o.consent && !consentOk)"
                v-model="chk[p.i]" @update:model-value="clk(p.i, $event)"></va-checkbox>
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

const clk = async (n: number, v?: boolean) => {
  console.log("clicked:",n)
  console.log(v ?? chk.value[n],options.value[n].type)
  if (v ?? chk.value[n]) {
    console.log('signal',props.signal)
    await eventBus.emit(props.signal!, options.value[n].type);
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

.thumb {
  background: #fff;
}

.thumb img {
  width: 48px;
  height: 48px;
  object-fit: contain;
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

.tooltip {
  visibility: hidden;
  position: absolute;
  left: 0;
  top: 0;
  width: 90%;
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
