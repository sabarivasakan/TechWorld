import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  adminLogin as loginRequest,
  adminRequest,
  fetchAdminProfile,
} from '../lib/adminApi'
import { loadStored, saveStored } from '../lib/storage'
import type { AdminProfile } from '../types'

const TOKEN_KEY = 'admin-token'

type AdminAuthValue = {
  profile: AdminProfile | null
  token: string | null
  isLoading: boolean
  login: (username: string, password: string) => Promise<AdminProfile>
  logout: () => Promise<void>
}

const AdminAuthContext = createContext<AdminAuthValue | null>(null)

/**
 * Holds the admin session in memory and in localStorage.
 *
 * The customer AuthProvider is separate on purpose: signing in as a shopper
 * never gives anyone access to the admin console.
 */
export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() =>
    loadStored<string | null>(TOKEN_KEY, null),
  )
  const [profile, setProfile] = useState<AdminProfile | null>(null)
  const [isLoading, setIsLoading] = useState(Boolean(token))

  useEffect(() => {
    if (!token) {
      setProfile(null)
      setIsLoading(false)
      return
    }

    let active = true
    setIsLoading(true)

    fetchAdminProfile(token)
      .then((data) => {
        if (active) setProfile(data)
      })
      .catch(() => {
        if (!active) return
        setToken(null)
        setProfile(null)
        saveStored(TOKEN_KEY, null)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [token])

  const login = useCallback(async (username: string, password: string) => {
    const session = await loginRequest(username, password)

    saveStored(TOKEN_KEY, session.token)
    setToken(session.token)
    setProfile({
      session_id: session.session_id,
      username: session.username,
      expires_at: session.expires_at,
    })

    return {
      session_id: session.session_id,
      username: session.username,
      expires_at: session.expires_at,
    }
  }, [])

  const logout = useCallback(async () => {
    const currentToken = token

    saveStored(TOKEN_KEY, null)
    setToken(null)
    setProfile(null)

    if (currentToken) {
      try {
        await adminRequest('/api/admin/logout', {
          method: 'POST',
          token: currentToken,
        })
      } catch {
        // The local session is already cleared; ignore network errors.
      }
    }
  }, [token])

  const value = useMemo<AdminAuthValue>(
    () => ({ profile, token, isLoading, login, logout }),
    [profile, token, isLoading, login, logout],
  )

  return (
    <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>
  )
}

export function useAdminAuth(): AdminAuthValue {
  const context = useContext(AdminAuthContext)
  if (!context) throw new Error('useAdminAuth must be used inside AdminAuthProvider')
  return context
}
