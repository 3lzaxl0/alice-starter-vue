import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from '@core/router'
import './assets/main.css'

import { configureApi } from '@core/infrastructure/http/axios.instance'
import idpClient, { attachFatRefreshInterceptor } from '@core/infrastructure/http/idp.client'
import { readAuthToken } from '@features/auth/services/token.storage'
import { useAuthStore } from '@features/auth/stores/auth.store'
import { useTheme } from '@shared/alice-ui'

async function bootstrap() {
  const app = createApp(App)
  const pinia = createPinia()

  app.use(pinia)

  // Initialize theme globally (Dark mode & Primary Color)
  useTheme().initTheme()

  // Configure auth store & HTTP clients before initializing router so F5 can refresh the fat token
  const authStore = useAuthStore(pinia)

  const handleUnauthorized = () => {
    authStore.handleForceLogout()
    if (router.currentRoute.value.name !== 'Login') {
      void router.replace({ name: 'Login' })
    }
  }

  configureApi({
    getToken: () => readAuthToken(),
    getUserId: () => authStore.user?.sub,
    onUnauthorized: handleUnauthorized,
  })

  attachFatRefreshInterceptor(idpClient, handleUnauthorized)

  // Attempt silent fat-token recovery from SameSite=Strict refresh cookie before first route guard
  await authStore.initializeSession()

  app.use(router)
  await router.isReady()

  app.mount('#app')
}

void bootstrap()
