<template>
  <div v-if="open" class="pop-content dc-pad">
    <p v-if="head" class="node-head">{{ head }}</p>
    <p>{{ $t("flow.cfg.params") }}</p>
    <div>
      <span>
        <div class="row">
          <span>{{ props.options.label }}</span>
          <va-select
            :model-value="props.options.current"
            :options="selectOptions"
            @update:model-value="update"
          ></va-select>
        </div>
      </span>
    </div>
  </div>
</template>

<script lang="ts" setup>

import { computed } from "vue"

import eventBus from '@/services/eventBus';

export interface CfgSelectParms {
    id: string // for translation
    type?: string // ui element: value input (url, text, number), select input , math operator (+,-,*,/), log operator (<,>,==,!=), switch
    label: string // label
    value: string | string[] // [select options] or [result]     min?: any //
    current?: string
  }


const props = withDefaults(
  defineProps<{
    signal: string
    head?: string
    options: CfgSelectParms
    open?: boolean
  }>(),
  { open: true }
)

const emit = defineEmits<{ (e: "dismiss", payload?: unknown): void }>()

const selectOptions = computed(() =>
  Array.isArray(props.options.value)
    ? props.options.value.map((s) => ({ text: s, value: s }))
    : []
)

const update = async (val: unknown) => {
  // Vuestic emits the full { text, value } option object — store the scalar
  const norm = (v: unknown): unknown => {
    if (v !== null && typeof v === 'object' && 'value' in (v as Record<string, unknown>)) {
      return norm((v as Record<string, unknown>).value)
    }
    return v
  }
  await eventBus.emit(props.signal, {id:"close", value:String(norm(val))} as CfgSelectParms);
}

const cancel = async () => {
  //console.log('cancel')
  await eventBus.emit(props.signal, {"id":"cancel","value":""} as CfgSelectParms);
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
