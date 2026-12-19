<template>
  <div class="print-page">
    <va-button class="noprint" @click="back">Back</va-button>
    <va-button class="noprint" :disabled="noprint" @click="printFunc">Print</va-button>

    <main v-html="parms.content" class="content"></main>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onActivated } from "vue";
// delay timer
import { DelayTimer } from "@/services/DelayTimer";

import { useRoute } from "vue-router";
import router from "@/router";

import { PrintStore } from "@/services/PrintStore";
const printStore = PrintStore();

const noprint = ref(true)

onMounted(() => {
  if (typeof window.print === "function")
    noprint.value = false
})

const printFunc = async () => {
  await DelayTimer(100)
  print()
}

const parms = computed(() => {
  const c = printStore.get()
  console.log("content", c.length)
  return {
    content:c
  }
})

/* NO
const parms = ref({});
watch(
  () => printStore.get,
  (content) => {
    parms.value = { content: printStore.get() };
    console.log("content", content.length);
  }
);
*/

const back = async () => {
  await router.push({ name: "Workspace" });
};


</script>

<style scoped>
h2 {
  page-break-before: always;
}

.print-page {
  overflow: auto;
  display: block;
  color:#000;
    background:#fff;
  --dc-bg: #fff;
  --dc-text: #000;
  --dc-border: #ccc;
}

.doclogo {
  width: 50%;
  margin-left: auto;
  margin-right: auto;
}

.docimg {
  width: 20%;
}


</style>

<style>
@media print {
  .noprint {
    display: none;
  }

  body {
    overflow: scroll !important;
    position: static !important;
  }

  /* shell ancestor chain: the app shell keeps .main-pane at height:100vh
     with .page-host as a scroll container — in print media that clips the
     flowing document to the first viewport page, so the PDF ended after
     page one (owner report 2026-12-17). Reset the whole chain so the
     browser paginates the full document. */
  #app,
  .shell,
  .shell > * {
    height: auto !important;
    min-height: 0 !important;
  }

  #app,
  .shell,
  .main-pane,
  .page-host {
    overflow: visible !important;
    position: static !important;
  }

  body.dark {
    color:#000;
    background:#fff;
    --dc-bg: #fff;
    --dc-text: #000;
    --dc-border: #ccc;
  }


  @page {
    size: A4 portrait; /* change to desired paper size and orientation */
    margin: 1cm; /* change to desired margin size */
  }

  article {
    page-break-after: always;
  }

  .content {
    width: 100%;
    position: relative;
    display: block;
  }

  h1,
  h2,
  h3 {
    text-align: center;
    padding-bottom: 1rem;
  }

  .content > p {
    padding: 1rem;
    text-justify: inter-word;
  }

  .content > span {
    padding-left: 1rem;
    padding-right: 1rem;
    text-justify: inter-word;
    border: solid 2px #888;
  }

  /* canvas-less display nodes (tables) are embedded as raw .dcDataTable
     markup by htmlDocs() — the on-screen styles are scoped to DanfoPlot.vue
     and did not travel, so the table printed as a borderless text dump
     (owner specimen tmp/Daten.Cafe.pdf 2026-12-19). Mirror the on-screen
     look here, in fixed light-palette colours (print stays light). */
  .content .dcDataTable {
    border-collapse: collapse;
    width: 100%;
  }

  .content .dcDataTable th,
  .content .dcDataTable td {
    border: 1px solid #ccc;
    padding: 6px 8px;
    text-align: left;
    vertical-align: top;
  }

  .content .dcDataTable th,
  .content .dcDataTable tr td:first-child {
    background-color: #f4f5f8;
    font-weight: bold;
    color: #000;
  }

  img {
    display: block;
    margin-left: auto;
    margin-right: auto;
    page-break-inside: avoid;
  }

  .print-page {
    overflow: auto !important;
    display: block !important;
    left: unset !important;
    right: unset !important;
    top: unset !important;
    bottom: unset !important;
    position: unset !important;
    flex-direction: unset !important;
    contain: unset !important;
    overflow: scroll !important;
  }

  .doclogo {
    width: 20%;
    padding-bottom: 2rem;
  }

  .docimg {
    width: 70%;
    border-radius: 30px;
    page-break-inside: avoid;
  }
}
</style>
