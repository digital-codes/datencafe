<template>
  <div class="dc-page">

    <div id="container">
      <div v-if="prerelease">
        <span class="prerelease">{{ $t("prerelease") }}</span>
      </div>

      <va-card v-for="(item,i) in items.en" :key="i" class="dc-card">
        <article>
          <va-card-title>
            <h3>{{ getItem(i,"title") }}</h3>
            <div class="image" v-if="item.icon > ''">
              <img :src="item.icon" :alt="item.alt" />
            </div>
            <div class="card-subtitle">{{ getItem(i,"date") }}, {{ getItem(i,"author") }}, 
              <a :href='"mailto:" +  getItem(i,"email")'>{{ getItem(i,"email") }}</a>
            </div>
          </va-card-title>

          <va-card-content class="mdWrap">
            <div v-html="getItem(i,'html')" class="tutor">
          </div>

        </va-card-content>
        <va-card-title v-if="item.link > ''" class="story-actions">
          <va-button @click="startStory(i)">{{$t('startStory')}}</va-button>
        </va-card-title>
        <span class="dc-note" v-if="item.link > ''">
          {{$t('startStoryHint')}} 
        </span>

        </article>
      </va-card>

    </div>

  </div>
</template>

<script setup lang="ts">
import { inject } from "vue"
const prerelease = inject<boolean>("prerelease")


// user store
import { UserStore } from '@/services/UserStore'
const userStore = UserStore()
//
// globals
import { Signals } from "@/services/GlobalDefs";
import eventBus from "@/services/eventBus";

//
import router from "@/router";


// https://lokalise.com/blog/vue-i18n/
// if we need translation inside methods, import this as well:
import { useI18n } from 'vue-i18n'
const { t, locale } = useI18n({ useScope: 'global' })

import stJson from "@/assets/stories/stories-md.json"
const items = stJson as unknown as Record<string, Array<Record<string, string>>>
const mdItems = items

const getItem = (idx: number, id: string): string => {
  const text = mdItems[locale.value][idx][id]
  return text
}

const triggerStory = () => {
  console.log("trigger story")
  eventBus.emit(Signals.TRIGGERSTORY);
}

const startStory = async (idx: number) => {
  console.log("Start " ,idx)
  // set starter link
  await userStore.setStarter(mdItems[locale.value][idx]["link"])
  // when to workspace has been loaded, we send the signal after a short delay
  // otherwise, workspace will check in onmounted, so no signal
  const rdy = await userStore.getFlowrdy()
  await router.push({
    name: "Workspace",
  });
  if (rdy) {
    setTimeout(triggerStory,500)
  }
}

</script>

<style scoped>

#container {
  text-align: center;
  margin:var(--dc-space-3);
  margin-left: auto;
  margin-right: auto;
  max-width: 996px;
  /*
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
  */
}

#container strong {
  font-size: 20px;
  line-height: 26px;
}

#container p {
  font-size: 16px;
  line-height: 22px;
  color: #8c8c8c;
  margin: 0;
}

#container a {
  text-decoration: none;
}

.thumb {
  width: 6rem;
}

.dc-card {
  margin-left: auto;
  margin-right: auto;
  max-width: 996px;
  background-color: var(--dc-bg-alt);
}

.image {
  background-color: #ddd;
  opacity:.8;
  padding: 1rem;
  margin-top:1rem;

}

body.dark .image {
  background-color: var(--dc-bg-alt);
  opacity: 1;
}

.image img {
  height: 150px;
  width: 100%;
  object-fit: contain; /* letterbox instead of cropping (owner: story
                          previews must show the whole artwork) */
}

.card-subtitle {
  color: var(--dc-text-soft);
  font-size: .9rem;
}

.mdWrap {
  text-align: justify;
}

.story-actions {
  padding-top: 0;
}

.dc-note {
  color: var(--dc-text-soft);
  font-size: .9rem;
}


</style>
