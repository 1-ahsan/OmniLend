const key = 'omnilend.owner'

export function ownerSession(data) {
  const { accessToken, user, mustChangePassword } = data ?? {}
  if (user?.accountType !== 'tenant_owner' || !user.tenantId) return null

  let claims
  try {
    const payload = accessToken.split('.')[1]
    claims = JSON.parse(atob(payload.replaceAll('-', '+').replaceAll('_', '/')))
  } catch {
    return null
  }
  if (!Number.isFinite(claims?.exp) || claims.exp * 1000 <= Date.now() ||
      !user.id || claims.id !== user.id || claims.tenantId !== user.tenantId ||
      claims.accountType !== user.accountType) return null

  return {
    accessToken, user, expiresAt: claims.exp * 1000,
    mustChangePassword: Boolean(mustChangePassword || user.mustChangePassword ||
      claims.purpose === 'replace_password'),
  }
}

export function restoreSession() {
  try {
    return ownerSession(JSON.parse(sessionStorage.getItem(key)))
  } catch {
    return null
  }
}

export function saveSession(session) {
  if (session) sessionStorage.setItem(key, JSON.stringify(session))
  else sessionStorage.removeItem(key)
}
