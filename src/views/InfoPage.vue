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
<!-- legacy-parity front page layout. NOT scoped: .dc-card lands on the
     Vuestic va-card root, which does not receive this component's data-v
     scope attribute (config-transport wrapper drops it, same pitfall as
     .lang-select in TitleBar2) — scoped rules would never match, so cards
     silently lost their surface, margins and centering -->
<style>
#container {
  text-align: center;
  margin: var(--dc-space-3);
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

/* one card per info item, centered column, vertical gap between cards */
.dc-card {
  margin: 1.25rem auto;
  max-width: 996px;
  background-color: var(--dc-bg-alt);
}

/* the card title area must stack (heading → image → date/link), it is a
   flex row in the Vuestic defaults which crams everything side by side —
   triple specificity beats the scoped .va-card__title[data-v] rules */
.dc-card .va-card-title.va-card__title {
  display: block;
  text-align: center;
  font-size: unset;
  letter-spacing: normal;
  line-height: normal;
  text-transform: none;
  font-weight: unset;
}

.dc-card .va-card-title.va-card__title h3 {
  margin: 0.75rem 0 0.25rem;
  font-size: 1.5rem;
  font-weight: 600;
  letter-spacing: normal;
  text-transform: none;
}

/* image block: grey placeholder area, image centered at natural width,
   capped like the legacy ion-img { height: 150px } */
.dc-card .image {
  background-color: #ddd;
  opacity: 0.8;
  padding: 1rem;
  margin: 1rem 0 0.5rem;
}

.dc-card .image img {
  display: block;
  height: auto;
  max-height: 150px;
  width: auto;
  max-width: 100%;
  margin: 0 auto;
}

.dc-card .attribution {
  display: block;
  font-size: 70%;
  color: #444;
  background: #eee;
}

.dc-card .card-subtitle {
  color: var(--dc-text-soft);
  font-size: 0.9rem;
  text-align: center;
}

/* full text always visible (owner decision 2026-12-14: the hover-expand
   clip of the legacy version read as broken text) */
.dc-card .infoCard {
  text-align: justify;
}

body.dark .dc-card .attribution {
  color: var(--dc-text);
  background: var(--dc-border);
}

body.dark .dc-card .image {
  background-color: var(--dc-bg-alt);
  opacity: 1;
}
</style>
