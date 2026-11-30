/**
 * Role-based permission map.
 * Defines what routes and actions each domainCode / authority has access to.
 */

export interface RoutePermission {
  /** Route path (must match navigation item `to`) */
  path: string
  /** If false, disables all actions (create, status changes, etc.) and row selection. Default: true */
  canActions?: boolean
  /** If true, auto-inject user's cencos in queries (no UI filter shown). Default: false */
  filterByCencos?: boolean
}

export interface RolePermissions {
  /** Human-readable label for this role */
  label: string
  /** Allowed routes and their constraints */
  routes: RoutePermission[]
}

/**
 * Central permission registry keyed by domainCode (or authority).
 * Add your application roles and allowed routes here.
 *
 * Example:
 * export const ROLE_PERMISSIONS: Record<string, RolePermissions> = {
 *   ADMIN: {
 *     label: 'Administrador',
 *     routes: [{ path: '/registros' }],
 *   },
 * }
 */
export const ROLE_PERMISSIONS: Record<string, RolePermissions> = {}
