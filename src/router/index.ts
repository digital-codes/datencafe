import { createRouter, createWebHistory } from 'vue-router';
import type { RouteRecordRaw } from 'vue-router';

import Home from '@/views/InfoPage.vue';

export const routes: Array<RouteRecordRaw> = [
  {
    path: '',
    redirect: '/info'
  },
  {
    // PWA start_url boots on /index.html — unmatched routes would show the
    // title bar's fallback question-mark icon until the first navigation
    path: '/index.html',
    redirect: '/info'
  },
  {
    name: "Info",
    path: '/info',
    component: Home
  },
  {
    name: "Data",
    path: '/open',
    component: () => import('@/views/DataPage.vue')
  },
  {
    name: "Instructions",
    path: '/instructions',
    component: () => import('@/views/InstructionsPage.vue')
  },
  {
    name: "Stories",
    path: '/stories',
    component: () => import('@/views/StoryPage.vue')
  },
  {
    name: "Login",
    path: '/login',
    component: () => import('@/views/LoginPage.vue')
  },
  {
    name: "Workspace",
    path: '/work',
    component: () => import ('@/views/WorkPage.vue'),
  },
  {
    name: "Advanced",
    path: '/advanced',
    component: () => import ('@/views/AdvancedPage.vue'),
  },
  {
    path: '/print',
    name: 'PrintPage',
    component: () => import('@/views/PrintPage.vue')
  }
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes
})

export default router
