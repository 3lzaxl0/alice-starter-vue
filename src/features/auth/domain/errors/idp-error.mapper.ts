import axios from 'axios'

/**
 * RFC 7807 ProblemDetail returned by the AIPSA IdP ([M11]).
 */
export interface IdpProblemDetail {
  type?: string
  title?: string
  status?: number
  detail?: string
  instance?: string
  codigo?: string
}

/**
 * Maps an IdP error to a user-friendly Spanish message by branching on `codigo`
 * (NEVER on `detail`, per IdP Manual [M11] & [M12]).
 */
export function mapIdpErrorMessage(error: unknown): string {
  if (axios.isAxiosError<IdpProblemDetail>(error)) {
    const status = error.response?.status
    const codigo = error.response?.data?.codigo

    switch (codigo) {
      case 'error.credenciales.invalidas':
      case 'error.cuenta.bloqueada':
      case 'error.cuenta.deshabilitada':
        return 'Usuario o contraseña incorrectos, o la cuenta no está disponible.'
      case 'error.app.sin.acceso':
        return 'No tienes acceso autorizado a esta aplicación.'
      case 'error.rol.no.asignado':
        return 'No tienes ese rol activo para esta aplicación.'
      case 'error.rol.requerido':
        return 'Debes seleccionar un rol para ingresar.'
      case 'error.token.invalido':
      case 'error.refresh.invalido':
      case 'error.refresh.expirado':
        return 'Tu sesión ha expirado. Inicia sesión nuevamente.'
      case 'error.equipo.no.vigente':
        return 'Tu equipo ya no se encuentra vigente. Contacta a soporte TI.'
      case 'error.validacion':
        return 'Verifica los datos ingresados e inténtalo nuevamente.'
      case 'error.interno':
        return 'Ocurrió un error en el servidor de autenticación. Intenta más tarde.'
    }

    if (status === 401) {
      return 'Usuario o contraseña incorrectos.'
    }
    if (status === 403) {
      return 'No tienes permisos para acceder a esta aplicación.'
    }
    if (!error.response) {
      return 'No se pudo conectar con el servidor de autenticación.'
    }
  }

  return 'No se pudo completar la autenticación. Inténtalo nuevamente.'
}
