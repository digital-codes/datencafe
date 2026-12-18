<template>
  <div v-if="open" class="pop-content dc-pad">
    <p v-if="head" class="node-head">{{ head }}</p>
    <p>{{ $t("flow.cfg.params") }}</p>
    <div>
    <span v-for="(option,idx) in options" :key="option.id">
      <div class="row">
        <span>{{ option.label }}: </span>
        <va-select
          v-if="option.type === 'select'"
          v-model="vals[idx]"
          :options="option.choices"
          @update:model-value="update(option.id, idx)"
        ></va-select>
        <va-input
          v-else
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
    type: string // ui element type: url, text, number, select
    label: string // label
    value?: string | string[] // default and return value
    choices?: string[] // select-type option list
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
  overflow-y: auto;
}

/* sm is 576, md is 768 */
@media only screen and (max-width: 768px) {
  .pop-content {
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

.dc-pad {
  padding: 1rem;
}

.popcheck {
    text-align:center;
  }

</style>
