<template>
  <div v-if="open" class="pop-content dc-pad">
    <p>{{ $t(props.message) }}</p>
  </div>
</template>

<script lang="ts" setup>

const props = withDefaults(
  defineProps<{
    signal: string
    message: string
    open?: boolean
  }>(),
  { open: true }
)

const emit = defineEmits<{ (e: "dismiss", payload?: unknown): void }>()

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

</style>
