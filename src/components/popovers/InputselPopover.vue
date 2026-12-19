<template>
  <div v-if="open" class="pop-content dc-pad">
    <p>{{ props.msg }}</p>
    <div>
    <va-button v-for="(item,idx) in portBtns" :key="idx" @click="select(item)">{{ item }}</va-button>
    </div>
    <div>
    <va-button preset="secondary" @click="emit('dismiss')">{{ $t("flow.select.cancel") }}</va-button>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { ref, onMounted } from "vue"

import eventBus from '@/services/eventBus';

const props = withDefaults(
  defineProps<{
    msg: string
    signal: string
    ports: Record<string, unknown>
    open?: boolean
  }>(),
  { open: true }
)

const emit = defineEmits<{ (e: "dismiss", payload?: unknown): void }>()

const portBtns = ref<string[]>([])

onMounted(() => {
  //console.log("Ports:",props.ports,props.ports.A)
  Object.keys(props.ports).forEach(e => {
    if (!props.ports[e]) {
      console.log("btn:",e)
      portBtns.value.push(e)
    }
  });
  //console.log("Btns:",portBtns.value)
})


const select = async (s: string) => {
  console.log('sel',s)
  console.log('signal',props.signal)
  await eventBus.emit(props.signal, s);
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
