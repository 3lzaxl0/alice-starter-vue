<script setup lang="ts">
import { onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ShieldCheck, ArrowRight, ArrowLeft } from 'lucide-vue-next'
import {
  AliceBadge,
  AliceButton,
  AliceCard,
  AliceFlex,
  AliceIcon,
  AliceNote,
  AliceText,
} from '@shared/alice-ui'
import { useAuthStore } from '../stores/auth.store'
import bgImage from '@/assets/background.webp'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

onMounted(async () => {
  if (!authStore.hasPendingLogin) {
    await router.replace({ name: 'Login' })
  }
})

async function handleSelectRole(roleId: number) {
  if (authStore.loading) return
  const ok = await authStore.activateRole(roleId)
  if (ok) {
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
    await router.replace(redirect)
  }
}

async function handleBackToLogin() {
  authStore.cancelPendingLogin()
  await router.replace({ name: 'Login' })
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

    <!-- Role Selector Card -->
    <div class="relative z-10 w-full max-w-md px-4">
      <AliceCard radius="3xl" shadow="2xl" :loading="authStore.loading" loading-text="Activando rol...">
        <template #header>
          <AliceFlex direction="col" align="center" gap="xs" expanded>
            <AliceIcon :icon="ShieldCheck" variant="primary" size="lg" radius="2xl" />
            <AliceText variant="h2" weight="bold" align="center">
              Selecciona tu rol
            </AliceText>
            <AliceText variant="description" color="muted" align="center">
              Elige el perfil con el que ingresarás en esta sesión.
            </AliceText>
          </AliceFlex>
        </template>

        <AliceFlex direction="col" gap="sm" expanded>
          <AliceNote v-if="authStore.error" variant="danger" :show-quotes="false">
            {{ authStore.error }}
          </AliceNote>

          <AliceCard
            v-for="role in authStore.pendingRoles"
            :key="role.roleId"
            radius="xl"
            shadow="sm"
            interactive
            @click="handleSelectRole(role.roleId)"
          >
            <AliceFlex justify="between" align="center" gap="md" expanded>
              <AliceFlex direction="col" gap="xs">
                <AliceFlex align="center" gap="sm">
                  <AliceText variant="subtitle" weight="semibold">
                    {{ role.roleDescription || role.roleName }}
                  </AliceText>
                  <AliceBadge
                    v-if="role.roleType"
                    :label="role.roleType"
                    variant="primary"
                  />
                </AliceFlex>
                <AliceText
                  v-if="role.roleDescription && role.roleName && role.roleDescription !== role.roleName"
                  variant="description"
                  color="muted"
                >
                  {{ role.roleName }}
                </AliceText>
                <AliceText v-if="role.authority" variant="caption" color="muted">
                  {{ role.authority }}
                </AliceText>
              </AliceFlex>
              <AliceIcon :icon="ArrowRight" variant="ghost" size="sm" />
            </AliceFlex>
          </AliceCard>
        </AliceFlex>

        <template #footer>
          <AliceFlex justify="center" expanded>
            <AliceButton
              variant="ghost"
              design="ghost"
              size="sm"
              :icon="ArrowLeft"
              :disabled="authStore.loading"
              @click="handleBackToLogin"
            >
              Ingresar con otro usuario
            </AliceButton>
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
