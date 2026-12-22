<template>
  <div class="dc-pad importPop">
    <p>{{ props.msg }}</p>
    <va-button @click="done">OK</va-button>
    <va-button @click="cancel">Cancel</va-button>

    <div class="container" v-if="showPreview">
    <table>
      <thead class="pophead">
        <th  v-for="(item,idx) in cols" :key="idx" class="popwrap">
          <div class="popfield popcheck">
            <va-checkbox v-model="colsCheck[idx]" @update:model-value="chg"></va-checkbox>
          </div>
          <va-input class="popfield popinput" type="text" v-model="newCols[idx]" @update:model-value="chg">
          </va-input>
        </th>

      </thead>
      <tbody class="popbody">
        <tr v-for="(row, rindex) in ((preview?.toArray(false) ?? []) as unknown[][])" :key="rindex">
          <td v-for="(col, cindex) in row" :key="cindex"  :class="isActive(cindex)">
            {{ col }}
          </td>
        </tr>
      </tbody>
    </table>
    <div ref="tbl"></div>
  </div>

</div>
</template>

<script lang="ts" setup>
import { ref, onMounted } from "vue"
import { DataFrame } from "dflib";

import eventBus from '@/services/eventBus';

const props = defineProps({
  msg: String,
  open: { type: Boolean, default: true },
  dt: {
    type: DataFrame, 
    required: true,
  },
})

const emit = defineEmits<{ (e: "dismiss", payload?: unknown): void }>()

const cols = ref<string[]>([])
const newCols = ref<string[]>([])
const colsCheck = ref<boolean[]>([])
const rows = ref([])

const preview = ref<DataFrame>()
const showPreview = ref(false)

const chg = async () => {
  console.log('x',colsCheck.value)
  await eventBus.emit('importSelection', {"close":false,"cols":newCols,"checked":colsCheck});
  // update preview table
  const activeCols = []
  colsCheck.value.forEach((e,idx) => {if (e) activeCols.push(cols.value[idx])})
  //console.log("active:",activeCols) 
  // we could use .loc to just display selected columns or
  // or use a class to show status 
  preview.value  = props.dt //.loc({columns: activeCols})
  //preview.value.print(2)
  //console.log(preview.value.columns,preview.value.values)
}


onMounted(() => {
  preview.value = props.dt
  cols.value = props.dt.columnNames() // copy cols
  newCols.value = JSON.parse(JSON.stringify(props.dt.columnNames())) // copy to new as well
  props.dt.columnNames().forEach((i: unknown, idx: number) => {colsCheck.value[idx] = true})
  console.log("Cols:",cols.value,colsCheck.value)
  showPreview.value = true
})

const done = async () => {
  await eventBus.emit('importSelection', {"close":true,"cols":newCols,"checked":colsCheck});
  emit("dismiss", {"close":true,"cols":newCols,"checked":colsCheck});
}

const  cancel = async () => {
  await eventBus.emit('importSelection', {"close":true,"cols":[],"checked":[]});
  emit("dismiss", {"close":true,"cols":[],"checked":[]});
}

const isActive = (i: number): string  => { 
  return colsCheck.value[i] ? "popfield activeCol" : "popfield disabledCol"
}

</script>


<style scoped>
.dc-pad {
  padding: 1rem;
}

.importPop {
  margin: 5px;
  max-height: calc(80vh - 100px);
  max-width: calc(100vw - 200px);
  overflow: auto;
}

/* sm is 576, md is 768 */
@media only screen and (max-width: 768px) {
  .importPop {
    max-height: calc(70vh - 8rem);
    max-width: calc(100vw - 1rem)!important;
  }
}

.popcheck {
    text-align:center;
  }
  
th.popwrap {
  border: solid 1px var(--dc-border);
  width:5rem;
}

thead.pophead {
  box-sizing: border-box;
  display:block;
  margin-right:var(--dc-space-3);
}

tbody.popbody {
  box-sizing: border-box;
  display:block;
  overflow:scroll;
  max-height: calc(20vh);
}


th.popfield {
  box-sizing: border-box;
  background-color: var(--dc-bg-alt);
  border:solid 2px var(--dc-border);
}

td.popfield {
  box-sizing: border-box;
  width:5rem;
  border:solid 1px var(--dc-border);
  padding: 5px;
}

td.popfield.activeCol {
  background-color:var(--dc-bg-alt);
}

td.popfield.disabledCol {
  background-color:var(--dc-surface);
}

va-input.popfield {
  box-sizing: border-box;
  background: var(--dc-bg-alt);
  padding: 5px;
}

</style>
