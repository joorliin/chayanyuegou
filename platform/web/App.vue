<script setup lang="ts">
import { defineAsyncComponent } from 'vue';
const Customer = defineAsyncComponent(() => import('./Customer.vue'));
const Admin = defineAsyncComponent(() => import('./Admin.vue'));
const admin = location.pathname.startsWith('/couple/admin');
</script>
<template><Admin v-if="admin" /><Customer v-else /></template>
