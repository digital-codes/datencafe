
<script setup lang="ts">
import { ref, onMounted,nextTick } from "vue"
import { defineAsyncComponent } from 'vue';
import { onActivated, onDeactivated, onUpdated } from "vue";

import { inject } from "vue"
const prerelease = inject<boolean>("prerelease")


// user store
import { UserStore, UserInfo } from "@/services/UserStore";
import { useAgent } from "@/services/agent";
import { watch } from "vue";
const userStore = UserStore();
const agent = useAgent();

const message = ref('Hello, World!');

const FlowLoading = ref(true)

type VizItem = {
  id: string;
  name: string;
  type: string;
};

const loaderVisible = ref(true)

onActivated(() => {
  console.log("WP Activated");
  // keep-alive re-entry (e.g. after the print/PDF trip): announce so canvas
  // display nodes (wordcloud) re-render with current theme tokens
  window.dispatchEvent(new Event("dc-work-activated"));
  // called on initial mount
  // and every time it is re-inserted from the cache
});

onDeactivated(() => {
  console.log("WP DeActivated");
  // called when removed from the DOM into the cache
  // and also when unmounted
});



onMounted(async () => {
  console.log("WP mounted")
  loaderVisible.value = true
  // agent pane: probe the /php relay at app load (badge is honest from
  // the start; the stateless relay has no auto chatter otherwise)
  agent.probe();
})

// after login: re-probe so the pane flips to connected without reopening
watch(
  () => userStore.exists(),
  (v) => {
    if (v) agent.probe();
  }
)

const WorkFlowAsync = defineAsyncComponent({
  // A factory function that returns a Promise that resolves to
  // the component definition.
  loader: () => import('../components/WorkFlow.vue').then((module) => {
    console.log('Cyto loaded');
    // Update the ref when the async loading is complete
    FlowLoading.value = false
    loaderVisible.value = false
    return module;
  })
});

// agent pane (phase 08): collapsible bottom drawer in the flow pane;
// covers the workpane on mobile screens
const AgentPaneAsync = defineAsyncComponent({
  loader: () => import('../components/agent/AgentPane.vue')
});

//import WorkFlow from '../components/WorkFlow.vue'

const addViz = (item: VizItem) => {
  console.log("Add:",item)
  items.value.unshift(item) //push(item)
}

const delViz = (id: string) => {
  console.log("Del:",id)
  console.log("Items before:",items.value,items.value.length)
  const idx = items.value.findIndex((e) => e.id == id)
  if (idx == -1)
    throw(new Error("Invalid id"))
  console.log("idx:",idx)
  items.value.splice(idx,1)
  console.log("Items after:",items.value,items.value.length)
}

/*
const DanfoPlotAsync = defineAsyncComponent({
  // A factory function that returns a Promise that resolves to
  // the component definition.
  loader: () => import('../components/DanfoPlot.vue').then((module) => {
    console.log('Danfo loaded');
    // Update the ref when the async loading is complete
    ShowLoading.value = false
    return module;
  })
});
*/
import DanfoPlot from '../components/DanfoPlot.vue'



// items
const items = ref<VizItem[]>([])


// globals
import { Signals } from "../services/GlobalDefs"
// listener
import { LinePlot } from "../classes/LinePlot"
import { BarPlot } from "../classes/BarPlot"
import { DataInfo } from "../classes/DataInfo"
import { RandomGen } from "../classes/RandomGen"


const flowArea = ref<HTMLElement | null>(null)
const vizArea = ref<HTMLElement | null>(null)
const hideViz = ref(true)

const scrollToBottom = () => {
  // Passing a duration to the method makes it so the scroll slowly
  // goes to the bottom instead of instantly
  hideViz.value = false
  //content.value.$el.scrollToBottom(500);
}
const scrollToTop = () => {
  // Passing a duration to the method makes it so the scroll slowly
  // goes to the top instead of instantly
  hideViz.value = true
  // content.value.$el.scrollToTop(500);
}

// dev-only HMR boundary (see WorkFlow.vue): a hot update of this view or its
// subtree must reset the design netlist and both panes — the default
// in-place patch leaves orphaned display-pane visuals (owner report
// 2026-12-19). Vite strips import.meta.hot from production builds.
if (import.meta.hot) {
  import.meta.hot.accept(() => {
    window.location.reload();
  });
}

</script>

<template>
  <div class="work-page">
    <div v-if="prerelease">
      <span class="prerelease">{{ $t("prerelease") }}</span>
    </div>

    <div v-if="!FlowLoading" class="switch hide-lg-up">
      <va-button
        id="scrollTopRef"
        class="switch-tab"
        :color="hideViz ? 'warning' : 'backgroundElement'"
        aria-label="show flow"
        @click="scrollToTop()"
      >
        <font-awesome-icon class="scroll-icon" aria-hidden="true" :icon="['fas', 'diagram-project']" />
        {{ $t("titles.work.flow") }}
      </va-button>

      <va-button
        id="scrollBottomRef"
        class="switch-tab"
        :color="!hideViz ? 'warning' : 'backgroundElement'"
        aria-label="show chart"
        @click="scrollToBottom()"
      >
        <font-awesome-icon class="scroll-icon" aria-hidden="true" :icon="['fas', 'chart-area']" />
        {{ $t("titles.work.view.title") }}
      </va-button>
    </div>

    <div class="columns">
      <div ref="flowArea" class="pane flowArea">
        <section>
          <div class="headline">
            <h3>{{$t("titles.work.flow")}}</h3>
          </div>
          <div class="canvas-host">
            <KeepAlive>
              <WorkFlowAsync msg="Flow demo" @add-viz="addViz" @del-viz="delViz" />
            </KeepAlive>
          </div>
          <AgentPaneAsync />
        </section>
      </div>

      <div ref="vizArea" id="viz" class="pane chartArea" :class="{covered: hideViz}">
        <section>
          <div class="headline">
            <h3>{{$t("titles.work.view.title")}}</h3>
          </div>
          <div class="chart-host">
            <!--
            <DanfoPlotAsync :propItems="items"/>
            -->
            <KeepAlive>
              <DanfoPlot :propItems="items"/>
            </KeepAlive>
          </div>
        </section>
      </div>
    </div>

    <va-modal
      v-model="loaderVisible"
      :z-index="70"
      hide-default-actions
      no-outside-dismiss
      no-esc-dismiss
    >
      <div class="loader-msg">Loading Flow ...</div>
    </va-modal>
  </div>
</template>

<style scoped>

.work-page {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.columns {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: row;
}

.pane {
  min-width: 0;
  min-height: 200px;
  border: 1px solid var(--dc-border);
  border-radius: 5px;
  box-sizing: border-box;
}

.pane section {
  position: relative; /* anchor for the agent overlay drawer */
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}

.flowArea {
  flex: 0 0 58.333%;
  max-width: 58.333%;
  display: flex;
  flex-direction: column;
}

.chartArea {
  flex: 1 1 41.667%;
  max-width: 41.667%;
  overflow: hidden;
}

.canvas-host {
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}

.chart-host {
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}

.loading {
  border: 2px solid var(--dc-danger);
  animation: blink-animation 1s steps(3, start) infinite;
  -webkit-animation: blink-animation 1s steps(3, start) infinite;
}
@keyframes blink-animation {
  to {
    visibility: hidden;
  }
}
@-webkit-keyframes blink-animation {
  to {
    visibility: hidden;
  }
}

.scroll-btn {
  font-size: 1rem;
  margin-top: 16px;
  margin-bottom: 10px;
  font-weight: 500;
  line-height: 1.2;
  position: relative;
  z-index: 5;
}

/* mobile pane switch: both tabs always visible, full width, the active one
   filled (warning accent) so the covered pane is unmistakable; flush below
   the shell bar — the saved strip feeds the panes */
.switch {
  display: flex;
  width: 94vw;
  margin-left: .5rem;
  gap: 0.5rem;
}

.switch .switch-tab {
  flex: 1 1 0;
  margin-top: 0;
  margin-bottom: 0;
  border-radius: 8px 8px 0 0;
  font-weight: 500;
  line-height: 1.2;
  position: relative;
  z-index: 5;
}

.scroll-icon {
  padding-left:.5rem;
  padding-right:.5rem;
}

.headline h3 {
  display:inline-block;
  margin-top:8px;
  margin-left: 8px;
  color: var(--dc-text, #000);
}

.loader-msg {
  font-weight: 500;
}

@media only screen and (max-width: 996px) {
  .columns {
    position: relative;
    /* flex-fill the REAL space between the tab row and the page bottom:
       vh ignores iOS browser toolbars (overlay), hard % starved Android —
       the flex chain is the only height every mobile browser agrees on */
    flex: 1 1 auto;
    height: auto;
    flex-direction: column; /* insurance: never render the panes side by side */
    width: 94vw;
    overflow: hidden;
    margin-bottom: .5rem;
    margin-left: .5rem;
    min-height: 300px;
  }

  .flowArea, .chartArea {
    position: absolute;
    top:0;
    left:0;
    width:100%!important;
    max-width:100%!important;
  }

  .flowArea {
    border:solid 2px var(--dc-secondary);
    height: 100%;
    z-index: 2;
    background: var(--dc-bg-alt, #fff);
    color: var(--dc-text, #000);
  }

  .chartArea {
    border: solid 2px var(--dc-primary);
    height: 100%;
    z-index: 3;
    background: var(--dc-bg-alt, #fff);
    color: var(--dc-text, #000);
  }

  .covered {
    z-index:1;
  }

  .scroll-btn {
    position: relative;
    z-index: 5;
  }
}


</style>
