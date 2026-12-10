<template>
  <div v-if="open" class="pop-content dc-pad">
    <p>{{ props.msg }}</p>
    <NodeSel :signal="signal" />
  </div>
</template>

<script lang="ts" setup>
import NodeSel  from '@/components/popovers/NodeSel.vue';

const props = withDefaults(
  defineProps<{
    msg: string
    signal: string
    open?: boolean
  }>(),
  { open: true }
)

const emit = defineEmits<{ (e: "dismiss", payload?: unknown): void }>()


</script>


<style scoped>

.pop-content {
  max-height: calc(80vh - 100px);
  max-width: calc(100vw - 100px);
  min-width: 280px;
  overflow: clip;
}

/* sm is 576, md is 768 */
@media only screen and (max-width: 768px) {
  .pop-content {
    max-height: calc(80vh - 1rem);
    max-width: calc(100vw - 1rem)!important;
  }
}
</style>
