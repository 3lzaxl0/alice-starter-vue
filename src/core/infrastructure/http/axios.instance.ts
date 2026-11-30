import axios, { type InternalAxiosRequestConfig, type AxiosResponse, type AxiosError } from 'axios'
import { beginRequest } from './requestHub'
import { APP_CONFIG } from '@core/config/app.config'
import { executeFatRefresh } from './idp.client'
import { clearAuthToken } from '@features/auth/services/token.storage'

interface CustomRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean
  meta?: {
    key?: string
    label?: string
    silent?: boolean
    timeoutMs?: number
    __reqId?: string
    __done?: () => void
  }
}

// --- Provider Contracts ---
export interface ApiProvider {
  getToken: () => string | null
  getUserId: () => string | undefined
  onUnauthorized: () => void
}

let provider: ApiProvider | null = null

export function configureApi(newProvider: ApiProvider) {
  provider = newProvider
}
// -----------------------

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL,
  headers: {
    'Accept-Language': APP_CONFIG.LANGUAGE,
  },
})

let isRefreshingApi = false
let apiRefreshQueue: Array<{
  resolve: (value: unknown) => void
  reject: (reason?: unknown) => void
  config: CustomRequestConfig
}> = []

function drainApiQueue(error: unknown, newToken: string | null = null) {
  apiRefreshQueue.forEach((item) => {
    if (error) {
      item.reject(error)
    } else if (newToken) {
      item.config.headers.Authorization = `Bearer ${newToken}`
      item.resolve(api(item.config))
    }
  })
  apiRefreshQueue = []
}

// REQUEST
api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (config.url) {
    config.url = config.url.replace(/([^:]\/)\/+/g, '$1')
  }

  // Use provided token/user if configured
  if (provider) {
    const token = provider.getToken()
    if (token && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`
    }

    const userId = provider.getUserId()
    if (userId) {
      config.headers['X-Usuario'] = userId
    }
  }

  // --- RequestHub logic ---
  const customConfig = config as CustomRequestConfig
  const method = (customConfig.method || 'GET').toUpperCase()
  const key = customConfig.meta?.key || `${method} ${customConfig.url}`
  const label = customConfig.meta?.label ?? key
  const silent = !!customConfig.meta?.silent
  const toMs = Number.isFinite(customConfig.meta?.timeoutMs) ? customConfig.meta!.timeoutMs! : 20000

  const { signal, id, done } = beginRequest(key, { label, timeoutMs: toMs, silent })
  customConfig.signal = signal
  customConfig.meta = { ...(customConfig.meta || {}), __reqId: id, __done: done }

  return customConfig
})

// RESPONSE
api.interceptors.response.use(
  (res: AxiosResponse) => {
    const config = res.config as CustomRequestConfig
    config.meta?.__done?.()
    return res
  },
  async (err: AxiosError) => {
    const config = err.config as CustomRequestConfig | undefined
    config?.meta?.__done?.()

    // On 401 (never on 403, per IdP Manual [M11]), attempt fat-token refresh before forcing logout
    if (err.response?.status === 401 && config && !config._retry) {
      config._retry = true

      if (isRefreshingApi) {
        return new Promise((resolve, reject) => {
          apiRefreshQueue.push({ resolve, reject, config })
        })
      }

      isRefreshingApi = true
      try {
        const { token } = await executeFatRefresh()
        drainApiQueue(null, token)
        config.headers.Authorization = `Bearer ${token}`
        return api(config)
      } catch (refreshError) {
        drainApiQueue(refreshError, null)
        clearAuthToken()
        if (provider) {
          provider.onUnauthorized()
        } else {
          window.location.href = `${import.meta.env.BASE_URL}login`
        }
        return Promise.reject(refreshError)
      } finally {
        isRefreshingApi = false
      }
    }

    return Promise.reject(err)
  },
)

export default api
