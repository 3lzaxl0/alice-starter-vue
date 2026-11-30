<script setup lang="ts">
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { AliceUnauthorized } from '@shared/alice-ui'
import { useAuthStore } from '../stores/auth.store'
import bgImage from '@/assets/background.webp'

const router = useRouter()
const authStore = useAuthStore()

onMounted(() => {
  if (authStore.activeRole) {
    void router.push('/')
  }
})

async function handleLogout() {
  await authStore.logout()
  await router.push({ name: 'Login' })
}

function handleGoHome() {
  void router.push('/')
}
</script>

<template>
  <div class="relative min-h-screen flex items-center justify-center overflow-hidden font-sans">
    <!-- Background -->
    <div class="fixed inset-0 z-0 text-white">
      <div
        class="absolute inset-0 bg-cover bg-center transition-opacity duration-100"
        :style="{ backgroundImage: `url(${bgImage})` }"
      ></div>
      <div
        class="absolute inset-0 bg-linear-to-b from-slate-900/60 via-slate-900/40 to-slate-950/80"
      ></div>
    </div>

    <!-- Content -->
    <div class="relative z-10 w-full max-w-2xl px-4">
      <AliceUnauthorized
        :show-home="Boolean(authStore.activeRole)"
        @logout="handleLogout"
        @go-home="handleGoHome"
      />
    </div>
  </div>
</template>

<style scoped>
.bg-cover {
  animation: slow-zoom 20s infinite alternate ease-in-out;
}

@keyframes slow-zoom {
  from {
    transform: scale(1);
  }
  to {
    transform: scale(1.1);
  }
}
</style>
