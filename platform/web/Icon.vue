<script setup lang="ts">
defineProps<{ name: string }>();
const paths: Record<string, string> = {
  heart:
    'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z',
  menu: 'M4 5h16M4 12h16M4 19h16',
  order: 'M7 3h10v4H7zM7 5H4v16h16V5h-3M8 12h8M8 16h5',
  flower:
    'M12 12C2 10 4 1 9 5c1-6 8-4 6 2 6-4 10 4 3 6 5 5-2 10-5 4-3 6-10 2-6-2-6 0-6-8 0-7M12 17v6',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-2a8 8 0 0 1 16 0v2',
  bag: 'M5 7h14l2 14H3L5 7ZM8 9V5a4 4 0 0 1 8 0v4',
  arrow: 'M5 12h14m-5-5 5 5-5 5',
  search: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0m-1 5 6 6',
  leaf: 'M20 3C4 1 0 11 8 17c8 6 14-3 12-14ZM4 21 17 7',
  close: 'm6 6 12 12M6 18 18 6',
};
</script>
<template>
  <svg
    class="icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path :d="paths[name] || paths.heart" />
  </svg>
</template>
