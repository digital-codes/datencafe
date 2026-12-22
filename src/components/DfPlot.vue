<template>
<div ref="plotWrap" class="container" :class="locking?'wrapLocked':'wrapFree'">
  <div v-if="items.length==0" >
    <p>{{$t("titles.work.view.placeholder")}}</p>

  </div>
  <!--
  <div v-for="(item,index) in items" :key="index" class="chartItem">
  -->
  <div v-for="(item,idx) in items" :key="item.id" :id="itemPrefix + item.id"  class="chartItem" :class="locked[idx]?'focus':'free'" >
    <h3 class="dftitle">{{ item.name }}
      <!-- :disabled="item.type == NodeSpec.LEAFLET" -->
    <va-button v-if="!locked[idx]" class="lock" preset="secondary" aria-label="lock" @click="lock(idx, true)" >
          <font-awesome-icon
            :icon="['fas', 'lock']"
            size="sm"
            class="toolbtn"
          ></font-awesome-icon>
        </va-button>
        <va-button v-if="locked[idx]" class="lock" preset="secondary" aria-label="unlock" @click="lock(idx, false)">
          <font-awesome-icon
            :icon="['fas', 'lock-open']"
            size="sm"
            class="toolbtn"
          ></font-awesome-icon>
        </va-button>
      </h3>
      <!--
      <div :id="prefix + item.id" :class="item.type == 'table'?'dftable':'dfchart' locked[idx]?'focus':'free'" >
      </div>
      -->
      <div :id="prefix + item.id" :class="chartClass(idx)" >
      </div>
  </div>
</div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, watchEffect, computed, nextTick } from "vue"
import type { PropType } from "vue"
// globals
import { PreFixes } from "../services/GlobalDefs"
import { Signals } from "../services/GlobalDefs"
import eventBus from '../services/eventBus';

import { NodeSpec } from "@/services/GlobalDefs";
// chart handle disposal for removed display divs
import { disposeChart } from "@/services/echarts";

type VizItem = {
  id: string;
  name: string;
  type: string;
};

// items
const props = defineProps({
    propItems: {
      type: Array as PropType<VizItem[]>,
      required: true,
    },
  });

const loaded = ref(false)
const items = ref<VizItem[]>([])
const prefix: string = PreFixes.PLOTPREFIX
const itemPrefix: string = "CHARTITEM-"
const locked = ref<boolean[]>([])

// same as for flowWrap ...
const ww = ref(800)
const wh = ref(400)
const plotWrap = ref<HTMLElement | null>(null)

onMounted(() => {
  // same as flowwrap
  ww.value = window.innerWidth
  wh.value = window.innerHeight
  if (plotWrap.value) {
    plotWrap.value.style.width = "100%" //String(ww.value) + "px"
  }
  // we can do this in css with calc ...
  //plotWrap.value.style.height = String(wh.value * .6) + "px"

  // here, we just initialize items. With initial value, watcheffect
  // will stilll be triggered ...
  items.value = [] //props.propItems
  locked.value = [] //props.propItems
  console.log("DfPlot Mounted:",items.value)
  loaded.value = true
})

const chartClass = (idx: number): Record<string, boolean> => {
    if (!loaded.value || !items.value) {
      return {}
    }
    console.log("Index",idx,items.value)
    const itemType = items.value[idx].type
    return {
      dftable: itemType == NodeSpec.TABLE,
      dfmap: itemType == NodeSpec.MAP || itemType == NodeSpec.LEAFLET,
      dfchart: itemType != NodeSpec.TABLE && itemType != NodeSpec.MAP && itemType != NodeSpec.LEAFLET,
      chartFocus: locked.value[idx]
    }
  }

watchEffect(() => {
  if (loaded.value && props.propItems) {
    console.log("DfPlot data update:", props.propItems)
    const newItems = JSON.parse(JSON.stringify(props.propItems)) as VizItem[]
    // dispose chart handles bound to removed display divs
    const newIds = new Set(newItems.map((i) => i.id))
    for (const item of items.value) {
      if (!newIds.has(item.id)) {
        disposeChart(document.getElementById(prefix + item.id))
      }
    }
    items.value = newItems
    locked.value = newItems.map(() => false)
  }
});

const locking = ref(false)

const lock = async (idx: number, state: boolean) => {
  console.log("lock:",idx,state)
  locked.value[idx] = state
  await nextTick()
  const item = document.getElementById(itemPrefix + items.value[idx].id)!
  const offset = item.offsetTop
  console.log("Offset:",offset)
  /*
  if (!item.style) item.style = {}
  if (state) {
    item.style.transform = "translate(0px,-" + String(offset - 100) + "px)"
  } else {
    item.style.transform = ""
  }
  */
  items.value.forEach((xi,xidx) => {
    const xitem = document.getElementById(itemPrefix + items.value[xidx].id)!
    if (state) {
      locking.value = true
      // lock one, hide others
      if (idx == xidx) {
        console.log("Locking item ",xitem.id)
        xitem.style.transform = "translate(0px,-" + String(offset - 60) + "px)"
        xitem.style.visibility = "visible"
        plotWrap.value!.style.overflow = "clip"
      } else {
        console.log("Hiding item ",xitem.id)
        xitem.style.transform = ""
        xitem.style.visibility = "hidden"
      }
    } else {
      // unhide all
      locking.value = false
      console.log("Free item ",xitem.id)
      xitem.style.transform = ""
      xitem.style.visibility = "visible"
      plotWrap.value!.style.overflow = "scroll"
    }
  })
}

/*
alternative
set container overflow to clip
transform translate item to top
set visibility of others to hidden

const element = document.getElementById("myDIV");
let pos = element.offsetTop;


*/

</script>

  <style scoped>

  .lock {
    vertical-align: middle;
  }

.focus1 {
  position: fixed;
  top: 150px;
  z-index: var(--z-pinned-preview);
  background: var(--dc-surface, #fff);
  height:calc(60vh);
}

.chartFocus {
  /*
  height:70%;
  */
}

.free {

}


  .container {
    /*
    max-height: 600px;
    */
    height: calc(70vh);
    padding-right: var(--dc-space-4);
    background: var(--dc-surface, #fff);
  }

  .wrapLocked {
    overflow:clip;
  }

  .wrapFree {
    overflow: scroll;
    overflow-x: hidden;
  }


/* must fix h3 color */
h3 {
  color: var(--dc-text, #000);
  border: solid 1px var(--dc-border, #ccc);
  margin:5px;
}

  .chartItem {
    /* contain every chart's internal stacking (leaflet panes use
       z-index 400) — untouched, they would escape into the page's root
       stacking context and cover body-level popovers */
    isolation: isolate;
    /*
    overflow-x: scroll;
    */
  }
  /* compute table width from number of columns in display class
  and set width via item prop. Scrolling-X handled via chartitem  */
  /* charts/tables/maps size to the display pane (100%), never wider than
     the padded container — prevents the horizontal scrollbar and keeps
     x-axis labels inside the visible area */
  .dfchart {
    color: var(--dc-text, #000);
    background-color: var(--dc-surface, #fff);
    height:350px;
    width: 100%;
    box-sizing: border-box;
  }

  .dfmap {
    color: var(--dc-text, #000);
    background-color: var(--dc-surface, #fff);
    height:350px;
    width: 100%;
    box-sizing: border-box;
  }

  /* table container: pane width, scrolls internally */
  .dftable {
    color: var(--dc-text, #000);
    background-color: var(--dc-surface, #fff);
    height:350px;
    width: 100%;
    box-sizing: border-box;
    overflow: auto;
  }

  :deep(.dcDataTable) {
    border-collapse: collapse;
    width: 100%;
  }

  :deep(.dcDataTable th),
  :deep(.dcDataTable td) {
    border: 1px solid var(--dc-border, #ccc);
    padding: 8px;
    text-align: left;
  }

  :deep(.dcDataTable th),
  :deep(.dcDataTable tr td:first-child) {
    color: var(--dc-text, #000);
    background-color: var(--dc-bg-alt, #f4f5f8);
    font-weight: bold;
  }

  :deep(.dfEmpty) {
    color: var(--dc-text-soft, #92949c);
    font-style: italic;
    padding: 12px;
  }

  @media only screen and (max-width: 996px) {
    .container {
      height: calc(60vh);
      padding-right: 10px;
    }

    /* the pinned preview is a fixed overlay whose z-index stays trapped in
       the chart pane's stacking context (mobile chartArea z-index) — below
       the tab row it is unreachable by the tabs and sits at the top of the
       work pane (titlebar 64+42 + tabs ≈ 160px) */
    .focus1 {
      top: 165px;
    }

    .dftable,
    .dfchart,
    .dfmap {
    width: 100%;
  }

  }


  </style>
