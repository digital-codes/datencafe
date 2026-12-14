<template>
  <nav class="menu" :class="{ open: open }">
    <ul class="menu-list">
      <li v-for="item in items" :key="item.to">
        <router-link
          :to="item.to"
          class="menu-item"
          :class="{ selected: route.name === item.name }"
          @click="emit('update:open', false)"
        >
          <font-awesome-icon aria-hidden="true" :icon="['fas', item.icon]" fixed-width />
          <span>{{ $t(item.label) }}</span>
        </router-link>
      </li>
    </ul>
  </nav>
  <div v-if="open" class="menu-backdrop" @click="emit('update:open', false)" />
</template>

<script setup lang="ts">
import { useRoute } from "vue-router";

defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  (e: "update:open", value: boolean): void;
}>();

const route = useRoute();

const items = [
  { name: "Info", to: "/info", icon: "coffee", label: "titles.about" },
  { name: "Data", to: "/open", icon: "book-atlas", label: "titles.data" },
  { name: "Stories", to: "/stories", icon: "book-open", label: "titles.stories" },
  { name: "Instructions", to: "/instructions", icon: "receipt", label: "titles.tutorial" },
  { name: "Workspace", to: "/work", icon: "wand-magic-sparkles", label: "titles.work.tab" },
  { name: "Advanced", to: "/advanced", icon: "rocket", label: "titles.advanced" },
  { name: "Login", to: "/login", icon: "user-secret", label: "titles.login" },
];
</script>

<style scoped>
/* overlay drawer on EVERY viewport (legacy ion-menu parity): closed by
   default, toggled by the title bar hamburger, backdrop closes it, and the
   parent App closes it on route change — no reserved page column anywhere */
.menu {
  position: fixed;
  top: 0;
  left: 0;
  width: 220px;
  height: 100vh;
  z-index: 60;
  background-color: var(--dc-surface);
  border-right: 1px solid var(--dc-border);
  padding: 1rem 0.5rem;
  box-sizing: border-box;
  transform: translateX(-100%);
  transition: transform 0.25s ease-out;
  box-shadow: 0 0 0.75rem rgba(0, 0, 0, 0.2);
}

.menu.open {
  transform: none;
}

.menu-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.menu-item {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.65rem 0.75rem;
  margin: 0.15rem 0;
  border-radius: 4px;
  color: var(--dc-text);
  text-decoration: none;
  font-weight: 500;
  cursor: pointer;
}

.menu-item svg {
  color: var(--dc-text-soft);
}

.menu-item:hover {
  background-color: var(--dc-bg-alt);
}

.menu-item.selected {
  background-color: var(--dc-bg-alt);
  color: var(--dc-primary);
}

.menu-item.selected svg {
  color: var(--dc-primary);
}

.menu-backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  background: rgba(0, 0, 0, 0.25);
}
</style>
