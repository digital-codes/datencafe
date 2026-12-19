<template>
  <div v-if="open" class="pop-content dc-pad">
    <p v-if="head" class="node-head">{{ head }}</p>
    <!-- top close: tall option forms stay closable without scrolling -->
    <div class="row pop-close-top">
      <va-button @click="close">{{ $t("flow.cfg.close") }}</va-button>
    </div>
    <p>{{ $t("flow.cfg.params") }}</p>
    <div>
    <span v-for="(option,idx) in options" :key="option.id">
      <div class="row" v-if="option.select">
        <span>{{ option.label }}: </span>
        <va-select
          :model-value="vals[idx]"
          :options="choiceOptions(idx)"
          @update:model-value="selUpdate($event, option.id, idx)"
        ></va-select>
      </div>
      <div class="row" v-else>
        <span>{{ option.label }}: </span>
        <va-input
          v-model="vals[idx]"
          :min="option.min"
          :max="option.max"
          :type="option.type"
          @update:model-value="valUpdate(option.id, idx)"
        ></va-input>
      </div>
    </span>
    <va-button @click="close">{{ $t("flow.cfg.close") }}</va-button>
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
import { ref, onMounted } from "vue"

import eventBus from '@/services/eventBus';

export interface CfgMixedParms {
    id: string // for translation
    type: string // ui element type: url, text, number
    label: string // label
    select: boolean
    value?: string | string[] // default and return value
    min?: string //
    max?: string //
    current?: string | number
}

const vals = ref<(string | number | undefined)[]>([])
const opts = ref<(string | string[] | undefined)[]>([])

const props = withDefaults(
  defineProps<{
    signal: string
    head?: string
    options: CfgMixedParms[]
    open?: boolean
  }>(),
  { open: true }
)

const emit = defineEmits<{ (e: "dismiss", payload?: unknown): void }>()

onMounted(() => {
  props.options.forEach((e) => {
    console.log("Prop:",e.value)
    opts.value.push(e.value)
    vals.value.push(e.current)
  })
})

const choiceOptions = (idx: number): { text: string; value: string }[] => {
  const raw = opts.value[idx]
  if (Array.isArray(raw)) {
    return raw.map((s) => ({ text: s, value: s }))
  }
  if (typeof raw === "string") {
    return raw.split("").map((s) => ({ text: s, value: s }))
  }
  return []
}

const selUpdate = async (val: unknown, id: string, idx: number) => {
  // Vuestic emits the full { text, value } option object — store the scalar
  const norm = (v: unknown): unknown => {
    if (v !== null && typeof v === 'object' && 'value' in (v as Record<string, unknown>)) {
      return norm((v as Record<string, unknown>).value)
    }
    return v
  }
  vals.value[idx] = norm(val) as string | number | undefined
}


const valUpdate = async (id: string, idx: number) => {
  console.log('ev',id,idx,vals.value)
  //const inp = await getInputElement
  //console.log('signal',props.signal)
  //await eventBus.emit(props.signal, {id:id,value:String(vals.value[idx])} as CfgMixedParms);
}

const close = async () => {
  //console.log('close')
  await eventBus.emit(props.signal, {"id":"close","value":JSON.stringify(vals.value)} as CfgMixedParms);
}

</script>

<style scoped>

.pop-content {
  max-height: calc(80vh - 100px);
  max-width: calc(100vw - 100px);
  min-width: 280px;
  overflow-y: auto;
}

/* sm is 576, md is 768 */
@media only screen and (max-width: 768px) {
  .pop-content {
    min-width: 0;
    max-height: calc(70vh - 8rem);
    max-width: calc(100vw - 1rem)!important;
  }
}

.node-head {
  font-weight: 600;
  color: var(--dc-text);
}

.row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.row > :last-child {
  flex: 1;
}

.pop-close-top {
  margin-bottom: 0.5rem;
}
.pop-close-top > :last-child {
  flex: none;
}

.dc-pad {
  padding: 1rem;
}

.popcheck {
    text-align:center;
  }

</style>
