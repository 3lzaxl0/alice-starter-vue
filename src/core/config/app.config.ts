/**
 * Global application configuration.
 * Centralized values for auth, title, and platform identification.
 */
export const APP_CONFIG = {
  /** Application code registered in the IdP */
  APP_CODE: (import.meta.env.VITE_APP_CODE || 'ALICE_STARTER').trim(),
  /** Human-readable title displayed in Login, Sidebar, and browser tab */
  APP_TITLE: (import.meta.env.VITE_APP_TITLE || 'Alice Starter').trim(),
  /** Platform identifier for the IdP login context */
  PLATFORM: 'web',
  /** Default UI language sent via Accept-Language header */
  LANGUAGE: 'es',
} as const
