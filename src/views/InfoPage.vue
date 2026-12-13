<template>
  <div class="dc-page">

    <div id="container">
      <div v-if="prerelease">
        <span class="prerelease">{{ $t("prerelease") }}</span>
      </div>

      <va-card v-for="(item,i) in infoItems.en" :key="i" class="dc-card">
        <article>
          <va-card-title>
            <h3>{{ infoItem(i,"title") }}</h3>
            <div class="image">
              <img :src="item.image" :alt="item.alt" />
              <span class="attribution">{{item.attribution}}</span>
            </div>
            <div class="card-subtitle">
              <p>{{ infoItem(i,"date") }} </p>
              <a v-if='infoItem(i,"link") > ""' :href='infoItem(i,"link")' target="_blank">{{ infoItem(i,"link")  }}</a>
            </div>
          </va-card-title>

          <va-card-content class="infoCard">
            <div v-html="infoItem(i,'html')" class="tutor">
            </div>

          </va-card-content>
        </article>
      </va-card>

    </div>

  </div>
</template>

<script setup lang="ts">

import { inject } from "vue"
const prerelease = inject<boolean>("prerelease")


// https://lokalise.com/blog/vue-i18n/
// if we need translation inside methods, import this as well:
import { useI18n } from 'vue-i18n'
const { t, locale } = useI18n({ useScope: 'global' })


import infoItems from "@/assets/info/info-md.json"
const mdItems = infoItems as Record<string, Array<Record<string, string>>>
const infoItem = (idx: number, id: string): string => {
  //console.log(idx,id,locale.value)
  //console.log(storyItems[locale.value])
  const text = mdItems[locale.value][idx][id]
  return text
}

// ----------------------------------------------



</script>

<style>
@media print {
  article {page-break-after: always;}
}
</style>
<style scoped>


#container {
  text-align: center;
  margin:10px;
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

.image img {
  height: 150px;
  width: 100%;
  object-fit: cover;
}

.attribution {
  display: block;
  font-size: 70%;
  color:#444;
  background: #eee;
}

.card-subtitle {
  color: var(--dc-text-soft);
  font-size: .9rem;
}

.infoCard {
  text-align: justify;
  max-height: 100px;
}
.infoCard:hover {
  max-height: unset;
}
.infoCard:active {
  max-height: unset;
}

</style>
