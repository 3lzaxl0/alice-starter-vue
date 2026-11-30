<script setup lang="ts">
import { computed } from 'vue'
import { useAuthStore } from '@features/auth/stores/auth.store'
import { AliceWelcome } from '@shared/alice-ui'
import { NAVIGATION_ITEMS } from '@features/main/constants/navigation'

const authStore = useAuthStore()

// Extract first name for a friendlier welcome
const firstName = computed(() => {
  const name = authStore.user?.name || authStore.user?.nombre || 'Usuario'
  const parts = name.trim().split(/\s+/)
  return parts[2] || parts[0] || 'Usuario'
})

const items = computed(() => NAVIGATION_ITEMS.filter((item) => authStore.canAccessRoute(item.to)))
</script>

<template>
  <div class="p-0 md:p-4">
    <AliceWelcome :user-name="firstName" :items="items" />
  </div>
</template>
