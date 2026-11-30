import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@features/auth/stores/auth.store'

// Modules Routes
import authRoutes from '@features/auth/auth.routes'
import mainRoutes from '@features/main/main.routes'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/auth',
      redirect: { name: 'Login' },
    },
    ...authRoutes,
    ...mainRoutes,
    {
      path: '/:pathMatch(.*)*',
      redirect: { name: 'Welcome' },
    },
  ],
})

router.beforeEach((to) => {
  const authStore = useAuthStore()

  const requiresAuth = to.matched.some((record) => record.meta.requiresAuth)
  const requiresGuest = to.matched.some((record) => record.meta.requiresGuest)

  // 1. Guard for guest pages (Login, RoleSelector) -> Redirect to Welcome if already authenticated
  if (requiresGuest && authStore.isAuthenticated) {
    return { name: 'Welcome' }
  }

  // 2. Guard for RoleSelector -> Requires an active pending multi-role login
  if (to.name === 'RoleSelector' && !authStore.hasPendingLogin) {
    return { name: 'Login' }
  }

  // 3. Guard for private pages -> Redirect to login preserving target route
  if (requiresAuth && !authStore.isAuthenticated) {
    return { name: 'Login', query: to.fullPath !== '/' ? { redirect: to.fullPath } : undefined }
  }

  // 4. Guard for role-based access -> Redirect to Welcome if the active role cannot access the route
  if (requiresAuth && authStore.isAuthenticated && authStore.activeRole) {
    if (to.name === 'Unauthorized') {
      return { name: 'Welcome' }
    }

    if (!authStore.canAccessRoute(to.path)) {
      return { name: 'Welcome' }
    }
  }
})

export default router
