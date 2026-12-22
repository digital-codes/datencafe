<template>
  <div class="login-page">
    <div id="container">
      <div v-if="prerelease">
        <span class="prerelease">{{ $t("prerelease") }}</span>
      </div>
      <!-- use en as default to get length of storylist -->
      <va-card class="light-card">
        <article>
          <va-card-title>{{ $t("login.titel") }}</va-card-title>
          <div class="card-subtitle">
            {{ $t("login.register") }}
          </div>
          <va-card-content>
            <div class="dc-pad">
              <form @submit.prevent="submitForm">
                <va-input
                  v-model="form.username"
                  type="text"
                  class="field"
                  :label="$t('login.user')"
                />
                <va-input
                  v-model="form.password"
                  type="password"
                  class="field"
                  :label="$t('login.pwd')"
                />
                <va-button type="submit" class="submit-btn">
                  {{ $t("login.submit") }}
                </va-button>
              </form>
            </div>
            <p v-if="loggedIn" class="loginGood">{{ $t("login.good") }}</p>
            <p v-if="loginFailed" class="loginBad">{{ $t("login.bad") }}</p>
            <!--
            <p v-if="checkLogin" class="loginGood">{{ $t("login.good") }}</p>
            <p v-else class="loginBad">{{ $t("login.bad") }}</p>

            -->
            <!--
            <p v-if="loginGood" class="loginGood">{{ $t("login.good") }}</p>
            <p v-if="loginBad" class="loginBad">{{ $t("login.bad") }}</p>
            -->
          </va-card-content>
        </article>
      </va-card>
    </div>
  </div>
</template>

<script setup lang="ts">

import { ref, onMounted, inject } from 'vue';

const prerelease = inject<boolean>("prerelease")


// user store
import { UserStore } from '@/services/UserStore'
const userStore = UserStore()

import { PreFixes, DEVPROXY } from "@/services/GlobalDefs";

const loggedIn = ref(false)
const loginFailed = ref(false)

//const checkLogin = computed(async () => await userStore.isTokenValid())

const form = ref({
  username: '',
  password: '',
});

onMounted ( async () => {
  loggedIn.value = await userStore.isTokenValid()

} )

const submitForm = async () => {
  const requestOptions = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...form.value, username: form.value.username.trim() })
  }
  const urls = ["/php/corsProxyLogin.php", DEVPROXY + "/php/corsProxyLogin.php"]
  for (let i = 0; i < urls.length; i++) {
    try {
      const u = urls[i]
      //console.log("Testing: ",u)
      const rsp = await fetch(u, requestOptions)
      if (rsp.status == 200) {
        const data = await rsp.json()
        //console.log(data);
        const token = data.token //JSON.parse(data)
        const key = data.key || "" //JSON.parse(data)
        await userStore.setToken(token,key)
        loggedIn.value = await userStore.isTokenValid()
        loginFailed.value = !loggedIn.value
        break;
      } else {
        await userStore.setToken("")
        loggedIn.value = false
        loginFailed.value = true
        throw (new Error("Request failed: " + String(rsp.status)))
      }
    } catch (e: any) {
      console.log("Error: ",e.message)
      loggedIn.value = false
      // no change to loggedIn yet
      await userStore.setToken("")
      //loginBad.value = true
      //loginGood.value = false
    }
  }
}

  /*
  fetch(DEVPROXY + '/php/corsProxyLogin.php', requestOptions)
  .then(response => {
    if (!response.ok) {
      loginBad.value = true
      loginGood.value = false
      userStore.clear()
      throw new Error('Network response was not ok: ' + String(response.status));
   }
   return response.text();
  })
  .then(data => {
    console.log(data);
    const token = JSON.parse(data)
    console.log(token)
    loginGood.value = true
    loginBad.value = false
    userStore.set(token)
  })
  .catch(error => {
    loginGood.value = false
    loginBad.value = true
    userStore.clear()
    console.error('There was an error:', error);
  });
  */


</script>

<style scoped>

.login-page {
  margin: var(--dc-space-3);
}

#container {
  text-align: center;
  margin-left: auto;
  margin-right: auto;
  max-width: 996px;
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

.light-card {
  background-color: var(--dc-bg-alt);
}

.card-subtitle {
  padding: 0 1.25rem;
  color: var(--dc-text-soft);
}

.dc-pad {
  padding: 1rem;
}

.field {
  width: 100%;
}

.submit-btn {
  width: 100%;
  margin-top: 1rem;
}

.loginGood {
  color: var(--dc-success)!important;
  background: var(--dc-bg);
}

.loginBad {
  color: var(--dc-danger)!important;
  background: var(--dc-bg);
}


</style>
