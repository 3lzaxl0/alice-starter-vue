import axios, { type AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from 'axios'
import { APP_CONFIG } from '@core/config/app.config'
import {
  clearAuthToken,
  readAuthToken,
  readRefreshToken,
  readSkinnyRefreshToken,
  writeAuthToken,
  writeRefreshToken,
  writeSkinnyRefreshToken,
} from '@features/auth/services/token.storage'

const AUTH_EXEMPT_ENDPOINTS = [
  '/auth/login',
  '/auth/refresh',
  '/auth/login_by_role/refresh',
  '/auth/logout',
  '/auth/password/forgot',
  '/auth/password/reset',
]

export function getIdpBaseUrl(): string {
  const base = (import.meta.env.VITE_API_IDP_URL || '').trim().replace(/\/+$/, '')
  const version = (import.meta.env.VITE_API_IDP_URL_VERSION || '/api/v1').trim()
  const normalizedVersion = version.startsWith('/') ? version : `/${version}`
  return `${base}${normalizedVersion}`
}

function isAuthExemptRequest(config?: InternalAxiosRequestConfig): boolean {
  if (!config?.url) return false
  const fullUrl = `${config.baseURL ?? ''}${config.url}`
  return AUTH_EXEMPT_ENDPOINTS.some((endpoint) => fullUrl.endsWith(endpoint))
}

interface FatRefreshResponse {
  token: string
  refreshToken?: string
  expiresIn?: number
  refreshExpiresIn?: number
  trackingId?: number
}

interface QueuedRequest {
  resolve: (value: unknown) => void
  reject: (reason?: unknown) => void
  config: InternalAxiosRequestConfig & { _retry?: boolean }
}

class SessionDisposedError extends axios.CanceledError<unknown> {
  constructor() {
    super('SESSION_DISPOSED')
  }
}

let isRefreshing = false
let pendingQueue: QueuedRequest[] = []
let sessionGeneration = 0

function drainQueue(client: AxiosInstance, error: unknown, newToken: string | null = null) {
  pendingQueue.forEach((item) => {
    if (error) {
      item.reject(error)
    } else if (newToken) {
      item.config.headers.Authorization = `Bearer ${newToken}`
      item.resolve(client(item.config))
    }
  })
  pendingQueue = []
}

async function withRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
  if (locks?.request) {
    return locks.request(`${APP_CONFIG.APP_CODE.toLowerCase()}_fat_refresh`, fn)
  }
  return fn()
}

/**
 * Renews the fat token using the opaque refresh token stored in the SameSite=Strict cookie.
 * Always rotates the refresh token cookie with the new value returned by the IdP ([M8.2]).
 */
export async function executeFatRefresh(): Promise<{ token: string }> {
  const generationAtStart = sessionGeneration
  return withRefreshLock(async () => {
    const refreshToken = readRefreshToken()
    if (!refreshToken) {
      throw new Error('No hay comprobante de renovación para el token gordo')
    }

    const baseUrl = getIdpBaseUrl().replace(/\/+$/, '')
    const { data } = await axios.post<FatRefreshResponse>(
      `${baseUrl}/auth/login_by_role/refresh`,
      { refreshToken },
      {
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'Accept-Language': APP_CONFIG.LANGUAGE,
        },
        timeout: 15000,
      },
    )

    if (generationAtStart !== sessionGeneration) {
      throw new SessionDisposedError()
    }

    writeAuthToken(data.token)
    if (data.refreshToken) {
      writeRefreshToken(data.refreshToken, data.refreshExpiresIn)
    }

    return { token: data.token }
  })
}

/**
 * Renews the skinny token via POST /auth/refresh using the skinny refresh cookie ([M8]).
 * Used when switching roles after a page reload (F5) where the in-memory skinny token is gone.
 */
export async function executeSkinnyRefresh(): Promise<{ token: string }> {
  const refreshToken = readSkinnyRefreshToken()
  if (!refreshToken) {
    throw new Error('No hay comprobante de renovación para el token flaco')
  }

  const baseUrl = getIdpBaseUrl().replace(/\/+$/, '')
  const { data } = await axios.post<FatRefreshResponse>(
    `${baseUrl}/auth/refresh`,
    { refreshToken },
    {
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Accept-Language': APP_CONFIG.LANGUAGE,
      },
      timeout: 15000,
    },
  )

  if (data.refreshToken) {
    writeSkinnyRefreshToken(data.refreshToken, data.refreshExpiresIn)
  }

  return { token: data.token }
}

export function resetRefreshState(): void {
  sessionGeneration += 1
  isRefreshing = false
  pendingQueue = []
}

/**
 * Attaches automatic fat-token refresh on HTTP 401 (never on 403, per IdP Manual [M11]).
 */
export function attachFatRefreshInterceptor(
  client: AxiosInstance,
  onForceLogout: () => void,
): void {
  client.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
      const originalConfig = error.config as
        | (InternalAxiosRequestConfig & { _retry?: boolean })
        | undefined

      if (
        !originalConfig ||
        isAuthExemptRequest(originalConfig) ||
        originalConfig._retry ||
        error.response?.status !== 401
      ) {
        return Promise.reject(error)
      }

      originalConfig._retry = true

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          pendingQueue.push({ resolve, reject, config: originalConfig })
        })
      }

      isRefreshing = true
      try {
        const { token } = await executeFatRefresh()
        drainQueue(client, null, token)
        originalConfig.headers.Authorization = `Bearer ${token}`
        return client(originalConfig)
      } catch (refreshError) {
        if (!(refreshError instanceof SessionDisposedError)) {
          drainQueue(client, refreshError, null)
          clearAuthToken()
          onForceLogout()
        }
        return Promise.reject(refreshError)
      } finally {
        isRefreshing = false
      }
    },
  )
}

/**
 * Dedicated Axios client for communicating with the AIPSA IdP.
 */
export const idpClient = axios.create({
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'Accept-Language': APP_CONFIG.LANGUAGE,
  },
})

idpClient.interceptors.request.use((config) => {
  config.baseURL = config.baseURL || getIdpBaseUrl()
  if (!isAuthExemptRequest(config) && !config.headers.Authorization) {
    const token = readAuthToken()
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
  }
  return config
})

export default idpClient
