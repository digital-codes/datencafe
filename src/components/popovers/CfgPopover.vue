<template>
  <div v-if="open" class="pop-content dc-pad">
    <p>{{ $t("flow.cfg.params") }}</p>
    <div>
    <span v-for="option in options" :key="option.id">
      <div class="row">
        <span>{{ option.label }}</span>
        <va-input v-if="(option.type=='url')" :model-value="option.value" :type="option.type"></va-input>
        <va-input v-if="(option.type=='text')" :model-value="option.value" :type="option.type"></va-input>
        <va-input v-if="((option.type=='number') && (option.min !== undefined) && (option.max !== undefined))"
          :model-value="option.value" :type="option.type"
          :min="option.min" :max="option.max"
        ></va-input>
        <va-input v-if="((option.type=='number') && (option.min === undefined) && (option.max !== undefined))"
          :model-value="option.value" :type="option.type"
          :max="option.max"
        ></va-input>
        <va-input v-if="((option.type=='number') && (option.min !== undefined) && (option.max === undefined))"
          :model-value="option.value" :type="option.type"
          :min="option.min"
        ></va-input>
      </div>
      <div class="row">
        <span>{{ option.label }}</span>
        <va-select v-if="(option.type=='math')" :model-value="option.value" :options="mathOptions" text-by="text" value-by="value"></va-select>
      </div>
    </span>
    </div>
  </div>
</template>

<script lang="ts" setup>
import eventBus from '@/services/eventBus';

export interface CfgSimpleParms {
    id: string // for translation
    type: string // ui element: value input (url, text, number), select input , math operator (+,-,*,/), log operator (<,>,==,!=), switch
    label: string // label
    value?: any // default and return value
    min?: any //
    max?: any //
}


const props = withDefaults(
  defineProps<{
    signal: string
    options: CfgSimpleParms[]
    open?: boolean
  }>(),
  { open: true }
)

const emit = defineEmits<{ (e: "dismiss", payload?: unknown): void }>()

const mathOptions = [
  { text: "+", value: "plus" },
  { text: "-", value: "minus" },
  { text: "*", value: "mult" },
  { text: "/", value: "div" },
]

const config = async () => {
  console.log("Cfg:",props.options)
  console.log('signal',props.signal)
  await eventBus.emit(props.signal, "config");
}
const download = async () => {
  console.log('signal',props.signal)
  await eventBus.emit(props.signal, "download");
}
const connect = async () => {
  console.log('signal',props.signal)
  await eventBus.emit(props.signal, "connect");
}
const remove = async () => {
  console.log('signal',props.signal)
  await eventBus.emit(props.signal, "remove");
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
