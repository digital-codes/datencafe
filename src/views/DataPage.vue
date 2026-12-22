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
          </va-card-title>

          <va-card-content class="mdWrap">
            <div v-html="getItem(i,'html')" class="tutor">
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


import items from "@/assets/open/open-md.json"
const mdItems = items as Record<string, Array<Record<string, string>>>
const getItem = (idx: number, id: string): string => {
  return mdItems[locale.value][idx][id]
}

</script>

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

.dc-card {
  margin-left: auto;
  margin-right: auto;
  max-width: 996px;
  background-color: var(--dc-bg-alt);
}

</style>

<style>

/* try to compensate fixed header */
/*
.tutor h3.anchor {
    display: block;
    position: relative;
    top: 250px;
    visibility: hidden;
}

target works, but is initially visible, hidden only after first click
:target {
  display: block;
  position: relative;
  top: -120px; 
  visibility: hidden;
}

use h5 hidden with underscore

*/
/* */
.tutor {
  text-align: justify;
}

.tutor h5 {
  visibility:hidden;
  display: block;
  position: relative;
  top: -100px; 
  height:0px;
}
/*
.tutor p, .tutor ul {
  text-align: left;
}
*/

.tutor h2, .tutor h3 {
  color: var(--dc-primary);
  text-align: center;
  font-size:120%;
  margin-bottom: 1rem;
  font-weight: bold;
}

.tutor h4 {
  color: var(--dc-primary);
  text-align: left;
  font-size:120%;
  margin-bottom: .5rem;
}

.tutor p {
  text-align: justify;
}

.tutor ul {
  text-align: left;
}


.tutor img {
  width: 200px;
  height:auto;
  display: block;
}

.tutor li img {
  width:var(--dc-control-box);
  height:auto;
  display:inline;
}

.tutor img.large {
  width:200px;
  height:auto;
  margin-left: auto;
  margin-right: auto;
  display: block;
}

.tutor img.wide {
  height: 4rem;
  width:auto;
  display:block;
}

.tutor table {
  margin-top: 1rem;
  margin-bottom: 1rem;
}
.tutor td, .tutor th {
  padding-left: .5rem;
  padding-right: .5rem;
  text-align: left;
}

.tutor .caption {
  font-size: 80%;
}

@media screen and (max-width: 996px) {

.tutor img {
  width: 100px;
  height:auto;
  display: block;
}

.tutor li img {
  width:32px;
  height:auto;
  display:inline;
}

.tutor img.large {
  width:120px;
  height:auto;
  margin-left: auto;
  margin-right: auto;
  display: block;
}

.tutor img.wide {
  height: 3rem;
  width:auto;
  display:block;
}
}
</style>
