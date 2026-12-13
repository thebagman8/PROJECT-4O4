import { isTauri } from '@tauri-apps/api/core'
import { getCurrent, onOpenUrl } from '@tauri-apps/plugin-deep-link'
import { supabaseClient } from './supabase'

function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : 'Could not complete desktop sign-in.'
}

export function getAuthRedirectUrl() {
  return isTauri() ? 'project404://auth/callback' : window.location.origin
}

export async function listenForDesktopAuthLinks(onError: (message: string) => void) {
  const client = supabaseClient
  if (!isTauri() || !client) return () => {}

  const processedCodes = new Set<string>()
  const processUrl = async (value: string) => {
    let url: URL
    try {
      url = new URL(value)
    } catch {
      return
    }

    if (url.protocol !== 'project404:' || url.hostname !== 'auth' || url.pathname !== '/callback') return

    const query = url.searchParams
    const hash = new URLSearchParams(url.hash.slice(1))
    const authError = query.get('error_description') ?? hash.get('error_description')
    if (authError) {
      onError(authError)
      return
    }

    const code = query.get('code')
    if (code) {
      if (processedCodes.has(code)) return
      processedCodes.add(code)
      const { error } = await client.auth.exchangeCodeForSession(code)
      if (error) onError(error.message)
      return
    }

    const accessToken = hash.get('access_token')
    const refreshToken = hash.get('refresh_token')
    if (accessToken && refreshToken) {
      const { error } = await client.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      })
      if (error) onError(error.message)
    }
  }

  const unlisten = await onOpenUrl((urls) => {
    urls.forEach((url) => {
      void processUrl(url).catch((error: unknown) => onError(messageFrom(error)))
    })
  })

  try {
    const currentUrls = await getCurrent()
    for (const url of currentUrls ?? []) await processUrl(url)
  } catch (error) {
    unlisten()
    throw error
  }

  return unlisten
}
