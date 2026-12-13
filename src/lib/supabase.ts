import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

export const supabaseConfigError = (() => {
  if (!supabaseUrl && !supabaseAnonKey) return ''
  if (!supabaseUrl || !supabaseAnonKey) {
    return 'Set both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable account sign-in.'
  }

  try {
    const url = new URL(supabaseUrl)
    const isLocalHttp = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)
    if (url.protocol !== 'https:' && !isLocalHttp) {
      return 'VITE_SUPABASE_URL must use HTTPS, except for a local development server.'
    }
  } catch {
    return 'VITE_SUPABASE_URL must be a valid URL.'
  }

  return ''
})()

export const supabaseClient = supabaseUrl && supabaseAnonKey && !supabaseConfigError
  ? createClient<Database>(supabaseUrl, supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
      },
    })
  : null
