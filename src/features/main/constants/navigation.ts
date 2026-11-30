import type { Component } from 'vue'

export interface NavigationItem {
  label: string
  to: string
  icon: Component
  description?: string
  color?: string
  /** If set, only users with at least one of these roleIds can see this item */
  requiredRoles?: number[]
  /** Enables scrolling on the dashboard content viewport */
  scrollable?: boolean
}

/**
 * Define sidebar navigation groups here.
 *
 * Example:
 * export const NAVIGATION_GROUPS = [
 *   {
 *     title: 'Operaciones',
 *     items: [
 *       { label: 'Registros', to: '/registros', icon: ClipboardList, description: 'Gestión de registros', scrollable: true },
 *     ],
 *   },
 * ]
 */
export const NAVIGATION_GROUPS: { title: string; items: NavigationItem[] }[] = []

// Flat list for backward compatibility
export const NAVIGATION_ITEMS: NavigationItem[] = NAVIGATION_GROUPS.flatMap((g) => g.items)
