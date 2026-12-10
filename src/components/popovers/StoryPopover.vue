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
          <va-select :options="catOptions" v-model="category" :placeholder="labels[locale].fields.cats" />
        </div>
      </div>
      <div class="itemrow">
        <div class="field list">
          <span>{{ labels[locale].fields.tagLabel }}</span>
          <va-select :multiple="true" :options="tagOptions" v-model="tags" :placeholder="labels[locale].fields.tags" />
        </div>
      </div>
      <div class="itemrow storyItem">
        <va-textarea class="story" v-model="story"
        :placeholder="labels[locale].fields.text" :autosize="true" :maxlength="1000">
        </va-textarea>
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
  //props.options.forEach(e => vals.value.push(e.value))
})

const close = async () => {
  //console.log('close')
  const dt = await new Date()
  const data = {
    "title":title.value,
    "author":author.value,
    "email":email.value,
    "date":dt.toISOString(),
    "link":link.value,
    "tags":tags.value,
    "category":category.value,
    "story":story.value
  }
  console.log("Update with:",data)
  await userStore.setTitle(title.value)
  await userStore.setAuthor(author.value)
  await userStore.setDate(data.date)
  await userStore.setEmail(email.value)
  await userStore.setLink(link.value)
  await userStore.setCategory(category.value)
  await userStore.setTags(tags.value)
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
  max-height: calc(80vh - 20px);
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
  max-height: 100px;
  overflow-y: auto;
}

:deep(textarea) {
  overflow: scroll;
}

:deep(.va-textarea),
va-select {
  width: 100%;
}

</style>
