<template>
  <div v-if="open" class="pop-content dc-pad">
    <p v-if="head" class="node-head">{{ head }}</p>
    <p>{{ $t("flow.ctx.actions") }}</p>
    <div>
    <span v-for="option in options" :key="option">
      <va-button v-if="option=='config'" @click="config">{{ $t("flow.ctx.config") }}</va-button>
      <va-button v-if="option=='connect'" @click="connect">{{ $t("flow.ctx.connect") }}</va-button>
      <va-button v-if="option=='upload'" @click="upload">{{ $t("flow.ctx.upload") }}</va-button>
      <va-button v-if="option=='download'" @click="download">{{ $t("flow.ctx.download") }}</va-button>
      <va-button v-if="option=='peek'" @click="peek">{{ $t("flow.ctx.peek") }}</va-button>
      <va-button v-if="option=='remove'" @click="remove">{{ $t("flow.ctx.remove") }}</va-button>
    </span>
    </div>
  </div>
</template>

<script lang="ts" setup>
import eventBus from '@/services/eventBus';

const props = withDefaults(
  defineProps<{
    signal: string
    head?: string
    options: string[]
    open?: boolean
  }>(),
  { open: true }
)

const emit = defineEmits<{ (e: "dismiss", payload?: unknown): void }>()

const config = async () => {
  console.log('signal',props.signal)
  await eventBus.emit(props.signal, "config");
}
const download = async () => {
  console.log('signal',props.signal)
  await eventBus.emit(props.signal, "download");
}
const peek = async () => {
  console.log('signal',props.signal)
  await eventBus.emit(props.signal, "peek");
}
const upload = async () => {
  console.log('signal',props.signal)
  await eventBus.emit(props.signal, "upload");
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

.dc-pad {
  padding: 1rem;
}

.popcheck {
    text-align:center;
  }

</style>
