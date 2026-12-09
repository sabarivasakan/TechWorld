import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { apiRequest } from '../lib/api'
import { loadStored, saveStored } from '../lib/storage'
import type { AuthSession, AuthUser } from '../types'

const TOKEN_KEY = 'auth-token'

type AuthValue = {
  user: AuthUser | null
  token: string | null
  isLoading: boolean
  login: (email: string, password: string) => Promise<AuthUser>
  register: (name: string, email: string, password: string) => Promise<AuthUser>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() =>
    loadStored<string | null>(TOKEN_KEY, null),
  )
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isLoading, setIsLoading] = useState(Boolean(token))

  // When the app starts (or the token changes), ask the backend who we are.
  // If the token is old or invalid, clear it and continue as a guest.
  useEffect(() => {
    if (!token) {
      setUser(null)
      setIsLoading(false)
      return
    }

    let active = true
    setIsLoading(true)

    apiRequest<AuthUser>('/api/auth/me', { token })
      .then((profile) => {
        if (active) setUser(profile)
      })
      .catch(() => {
        if (!active) return
        setToken(null)
        setUser(null)
        saveStored(TOKEN_KEY, null)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [token])

  const login = useCallback(async (email: string, password: string) => {
    const session = await apiRequest<AuthSession>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    })

    saveStored(TOKEN_KEY, session.token)
    setToken(session.token)
    setUser(session.user)

    return session.user
  }, [])

  const register = useCallback(async (name: string, email: string, password: string) => {
    const session = await apiRequest<AuthSession>('/api/auth/register', {
      method: 'POST',
      body: { name, email, password },
    })

    saveStored(TOKEN_KEY, session.token)
    setToken(session.token)
    setUser(session.user)

    return session.user
  }, [])

  const logout = useCallback(async () => {
    const currentToken = token

    // Clear the browser state first so the UI responds immediately.
    saveStored(TOKEN_KEY, null)
    setToken(null)
    setUser(null)

    if (currentToken) {
      try {
        await apiRequest('/api/auth/logout', { method: 'POST', token: currentToken })
      } catch {
        // The local session is already gone; a network error here is harmless.
      }
    }
  }, [token])

  const value = useMemo<AuthValue>(
    () => ({ user, token, isLoading, login, register, logout }),
    [user, token, isLoading, login, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
