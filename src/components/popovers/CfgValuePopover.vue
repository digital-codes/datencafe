<template>
  <div v-if="open" class="pop-content dc-pad">
    <p v-if="head" class="node-head">{{ head }}</p>
    <p>{{ $t("flow.cfg.params") }}</p>
    <div>
    <span v-for="(option,idx) in options" :key="option.id">
      <div class="row">
        <span>{{ option.label }}: </span>
        <va-input
          v-model="vals[idx]"
          :min="option.min"
          :max="option.max"
          :type="option.type"
          @update:model-value="update(option.id, idx)"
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

export interface CfgValueParms {
    id: string // for translation
    type: string // ui element type: url, text, number
    label: string // label
    value?: string | string[] // default and return value
    min?: string //
    max?: string //
}

const vals = ref<(string | number | undefined)[]>([])

const props = withDefaults(
  defineProps<{
    signal: string
    head?: string
    options: CfgValueParms[]
    open?: boolean
  }>(),
  { open: true }
)

const emit = defineEmits<{ (e: "dismiss", payload?: unknown): void }>()

onMounted(() => {
  // TEMP diagnosis (popover head line): runtime props + rendered elements
  const mid = "cfgvalue"; setTimeout(() => {
    console.log(`[head-diag ${mid}] open=${props.open} head=${JSON.stringify(props.head)}` +
      ` els=${document.querySelectorAll(".node-head").length}`);
  }, 400);

  props.options.forEach(e => vals.value.push(e.value as string | undefined))
})

const update = async (id: string, idx: number) => {
  console.log('ev',id,idx,vals.value)
  //const inp = await getInputElement
  console.log('signal',props.signal)
  await eventBus.emit(props.signal, {id:id,value:String(vals.value[idx])} as CfgValueParms);
}

const close = async () => {
  //console.log('close')
  await eventBus.emit(props.signal, {"id":"close","value":JSON.stringify(vals.value)} as CfgValueParms);
}

</script>


<style scoped>

.pop-content {
  max-height: calc(80vh - 100px);
  max-width: calc(100vw - 200px);
  overflow: clip;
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

.dc-pad {
  padding: 1rem;
}

.popcheck {
    text-align:center;
  }

</style>
