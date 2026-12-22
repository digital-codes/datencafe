<template>
  <div class="dc-pad storyPop">
    <p>{{ labels[locale].fields.heading }}</p>
    <div>
      <va-input type="text" :placeholder="labels[locale].fields.title" v-model="title" />
      <va-input type="text" :placeholder="labels[locale].fields.author" v-model="author" />
      <va-input type="email" :placeholder="labels[locale].fields.email" v-model="email" />
      <div class="itemrow">
        <div class="field list">
          <span>{{ labels[locale].fields.catLabel }}</span>
          <va-select :options="catOptions" text-by="text" value-by="value" v-model="category" :placeholder="labels[locale].fields.cats" />
        </div>
      </div>
      <div class="itemrow">
        <div class="field list">
          <span>{{ labels[locale].fields.tagLabel }}</span>
          <va-select :multiple="true" :options="tagOptions" text-by="text" value-by="value" v-model="tags" :placeholder="labels[locale].fields.tags" />
        </div>
      </div>
      <div class="itemrow storyItem">
        <va-textarea class="story" v-model="story"
        :placeholder="labels[locale].fields.text" :autosize="true" :maxlength="1000">
        </va-textarea>
      </div>
      <div class="itemrow storyItem">
        <span class="seq">{{ labels[locale].fields.agentSeq }}</span>
        <ol class="seqList">
          <template v-for="(task, i) in seqPairs" :key="i">
            <li class="q">
              <span class="who">{{ labels[locale].fields.you }}</span> {{ task }}
            </li>
            <li v-if="seqReplies[i]" class="a">
              <span class="who">{{ labels[locale].fields.assistant }}</span> {{ seqReplies[i] }}
            </li>
          </template>
        </ol>
      </div>
      <va-button @click="close">{{$t("flow.cfg.close")}}</va-button>
    </div>
</div>
</template>

<script lang="ts" setup>
 
import { ref, onMounted, computed } from "vue"

import eventBus from '@/services/eventBus';

import { UserStore, UserInfo } from '@/services/UserStore'
const userStore = UserStore();

import { useI18n } from 'vue-i18n'
const { t, locale } = useI18n({ useScope: 'global' })

import { storyScalar, storyScalarList } from '@/services/StringUtils'

import labelsJson from "@/assets/stories/catsAndTags.json" 

type StoryLabels = {
  fields: Record<string, string>
  categories: { labels: string[]; icons: string[] }
  tags: string[]
}
const labels = labelsJson as unknown as Record<string, StoryLabels>

const title = ref("")
const author = ref("")
const email = ref("")
const date = ref("")
const link = ref("")
const story = ref("")
const seqTasks = ref<string[]>([])
const seqReplies = ref<string[]>([])

// paired conversation diary: user queries with the matching textual reply
const seqPairs = computed(() => seqTasks.value)
const category = ref("")
const tags = ref<string[]>([])

const props = defineProps({
  signal: String,
  open: { type: Boolean, default: true },
})

const emit = defineEmits<{ (e: "dismiss", payload?: unknown): void }>()

const cats = (idx: number): { label: string; icon: string } => {
  const cat = {"label":labels[locale.value].categories.labels[idx],
  "icon":labels[locale.value].categories.icons[idx]
  }
  return cat
}
const tg = (idx: number): string => {
  const tag = labels[locale.value].tags[idx]
  return tag
}

const catOptions = computed(() =>
  labels['en'].categories.labels.map((_l: string, idx: number) => {
    const c = cats(idx)
    return { text: c.label, value: c.label }
  })
)

const tagOptions = computed(() =>
  labels['en'].tags.map((_t: string, idx: number) => {
    const val = tg(idx)
    return { text: val, value: val }
  })
)

onMounted(async () => {
  // load from store
  const oldStory = await userStore.getStory()
  console.log("Old Story:",story)
  title.value = oldStory.title 
  author.value = oldStory.author 
  email.value = oldStory.email
  date.value = oldStory.date
  link.value = oldStory.link
  story.value = oldStory.text
  category.value = oldStory.category
  tags.value = oldStory.tags
  seqTasks.value = Array.isArray((oldStory as any).agentTasks)
    ? ((oldStory as any).agentTasks as string[]).slice()
    : [];
  seqReplies.value = Array.isArray((oldStory as any).agentReplies)
    ? ((oldStory as any).agentReplies as string[]).slice()
    : [];
  //props.options.forEach(e => vals.value.push(e.value))
})

const close = async () => {
  //console.log('close')
  const dt = await new Date()
  // scalars, never VaSelect option objects: the objects used to reach the
  // exported design JSON and print as "[object Object]" (owner PDF report
  // 2026-12-17). The setters normalise too — this keeps the local data
  // shape clean for any caller of the payload.
  const cat = storyScalar(category.value)
  const tagList = storyScalarList(tags.value)
  const data = {
    "title":title.value,
    "author":author.value,
    "email":email.value,
    "date":dt.toISOString(),
    "link":link.value,
    "tags":tagList,
    "category":cat,
    "story":story.value
  }
  console.log("Update with:",data)
  await userStore.setTitle(title.value)
  await userStore.setAuthor(author.value)
  await userStore.setDate(data.date)
  await userStore.setEmail(email.value)
  await userStore.setLink(link.value)
  await userStore.setCategory(cat)
  await userStore.setTags(tagList)
  await userStore.setText(story.value)
  await eventBus.emit(props.signal!, {"id":"close"});
  emit("dismiss", {"id":"close"});

}

</script>


<style scoped>
.dc-pad {
  padding: 1rem;
}

.storyPop {
  margin: 5px;
  min-width: 300px;
  max-height: calc(80vh - var(--dc-popover-inset));
  max-width: calc(100vw - 20px);
  overflow-y: auto;
}

.itemrow {
  padding: 0.5rem 0.75rem;
  border-radius: 4px;
}

.itemrow:hover {
  background-color: var(--dc-bg-alt);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.list {
  width: 48%;
}

.storyItem {
  max-height: 240px;
  overflow-y: auto;
}

.seq {
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.4px;
  opacity: 0.6;
}
.seqList {
  margin: 0.4rem 0 0 1rem;
  padding: 0;
  font-size: 0.78rem;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}
.seqList li {
  list-style: none;
  white-space: pre-wrap;
}
.seqList .who {
  display: inline-block;
  font-size: 0.62rem;
  text-transform: uppercase;
  letter-spacing: 0.4px;
  border: 1px solid var(--dc-border, #d8dbe2);
  border-radius: 999px;
  padding: 0 0.4rem;
  margin-right: 0.3rem;
  opacity: 0.75;
}
.seqList .a {
  color: var(--dc-text-soft, #5b6472);
}
.seqList .q {
  font-weight: 600;
}

:deep(textarea) {
  overflow: scroll;
}

:deep(.va-textarea),
va-select {
  width: 100%;
}

</style>
