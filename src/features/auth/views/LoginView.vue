<script setup lang="ts">
import { onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth.store'
import { APP_CONFIG } from '@core/config/app.config'
import { AliceCard, AliceFlex, AliceText } from '@shared/alice-ui'
import LoginForm from '../components/LoginForm.vue'
import bgImage from '@/assets/background.webp'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

onMounted(() => {
  authStore.clearError()
})

async function handleSubmit({ user, pass }: { user: string; pass: string }) {
  if (authStore.loading) return

  const result = await authStore.login({ username: user, password: pass })
  if (result === 'needs-role') {
    await router.replace({ name: 'RoleSelector', query: route.query })
    return
  }

  if (result === 'authorized') {
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
    await router.replace(redirect)
  }
}
</script>

<template>
  <div class="relative min-h-screen flex items-center justify-center overflow-hidden font-sans">
    <!-- Background -->
    <div class="fixed inset-0 z-0">
      <div
        class="absolute inset-0 bg-cover bg-center transition-opacity duration-100"
        :style="{ backgroundImage: `url(${bgImage})` }"
      ></div>
      <div
        class="absolute inset-0 bg-linear-to-b from-slate-900/40 via-slate-900/20 to-slate-950/60"
      ></div>
    </div>

    <!-- Content Card -->
    <div class="relative z-10 w-full max-w-sm px-4">
      <AliceCard radius="3xl" shadow="2xl" align-title="center">
        <template #header>
          <AliceFlex justify="center" expanded>
            <AliceText variant="h2" weight="bold" align="center">
              {{ APP_CONFIG.APP_TITLE }}
            </AliceText>
          </AliceFlex>
        </template>

        <LoginForm :loading="authStore.loading" :error="authStore.error" @submit="handleSubmit" />

        <template #footer>
          <AliceFlex justify="center" expanded>
            <AliceText variant="caption" color="muted" align="center">
              AGROINDUSTRIAL PARAMONGA S.A.
            </AliceText>
          </AliceFlex>
        </template>
      </AliceCard>
    </div>
  </div>
</template>

<style scoped>
.bg-cover {
  animation: slow-zoom 10s infinite alternate ease-in-out;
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
