import { useState, type FormEvent } from 'react'
import { ArrowUpRight, LoaderCircle, LockKeyhole, Mail, Sparkles } from 'lucide-react'
import { getAuthRedirectUrl } from './lib/desktopAuthLinks'
import { supabaseClient } from './lib/supabase'

type AuthScreenProps = { error?: string; isConfigurationError?: boolean; recoveryMode?: boolean }
type AuthMode = 'sign-in' | 'sign-up' | 'reset' | 'new-password'

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}

function AuthScreen({ error: startupError = '', isConfigurationError = false, recoveryMode = false }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>(recoveryMode ? 'new-password' : 'sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(startupError)
  const [message, setMessage] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabaseClient) return

    setPending(true)
    setError('')
    setMessage('')

    try {
      if (mode === 'sign-up') {
        const { data, error: signUpError } = await supabaseClient.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { display_name: displayName.trim() },
            emailRedirectTo: getAuthRedirectUrl(),
          },
        })
        if (signUpError) throw signUpError
        if (!data.session) {
          setMessage('Check your email for a confirmation link, then return here to sign in.')
        }
      } else if (mode === 'reset') {
        const { error: resetError } = await supabaseClient.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: getAuthRedirectUrl(),
        })
        if (resetError) throw resetError
        setMessage('If an account exists for that email, a password reset link is on its way.')
      } else if (mode === 'new-password') {
        const { error: updateError } = await supabaseClient.auth.updateUser({ password })
        if (updateError) throw updateError
      } else {
        const { error: signInError } = await supabaseClient.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (signInError) throw signInError
      }
    } catch (submitError) {
      setError(getErrorMessage(submitError))
    } finally {
      setPending(false)
    }
  }

  const isReset = mode === 'reset'
  const isNewPassword = mode === 'new-password'
  const title = isReset || isNewPassword ? 'A fresh start.' : mode === 'sign-up' ? 'Make yourself at home.' : 'Good to see you.'
  const description = isReset
    ? 'We’ll send a secure password reset link to your email.'
    : isNewPassword
      ? 'Choose a new password for your account.'
      : mode === 'sign-up'
        ? 'Create your account and start building with your people.'
        : 'Sign in to continue to your builder HQ.'

  return (
    <main className="auth-screen">
      <section className="auth-card">
        <a className="auth-brand" href="/" aria-label="PROJECT 404 home">
          <img src="/project404-logo.png" alt="" />
          <span><strong>PROJECT <i>404</i></strong><small>THE WORLD OF BUILDERS</small></span>
        </a>
        <div className="auth-emblem"><Sparkles size={18} /></div>
        <span className="section-kicker">YOUR BUILDER HQ</span>
        <h1>{title}</h1>
        <p className="auth-description">{description}</p>

        <form className="auth-form" onSubmit={(event) => void submit(event)}>
          {mode === 'sign-up' && (
            <label>
              <span>DISPLAY NAME</span>
              <input autoComplete="name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={80} required />
            </label>
          )}
          {!isNewPassword && <label>
            <span>EMAIL ADDRESS</span>
            <span className="auth-input"><Mail size={15} /><input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></span>
          </label>}
          {!isReset && (
            <label>
              <span>{isNewPassword ? 'NEW PASSWORD' : 'PASSWORD'}</span>
              <span className="auth-input"><LockKeyhole size={15} /><input type="password" autoComplete={mode === 'sign-up' || isNewPassword ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} required /></span>
            </label>
          )}
          {mode === 'sign-in' && <button className="auth-text-button" type="button" onClick={() => { setMode('reset'); setError(''); setMessage('') }}>Forgot password?</button>}
          {error && <p className="auth-alert" role="alert">{error}</p>}
          {message && <p className="auth-success" role="status">{message}</p>}
          <button className="button button-primary auth-submit" disabled={pending || isConfigurationError} type="submit">
            {pending ? <LoaderCircle size={16} className="auth-spinner" /> : null}
            {isReset ? 'Send reset link' : isNewPassword ? 'Update password' : mode === 'sign-up' ? 'Create account' : 'Sign in'}
            {!pending && <ArrowUpRight size={15} />}
          </button>
        </form>

        <div className="auth-switch">
          {isReset ? (
            <button type="button" onClick={() => { setMode('sign-in'); setError(''); setMessage('') }}>Back to sign in</button>
          ) : !isNewPassword ? (
            <>
              <span>{mode === 'sign-up' ? 'Already have an account?' : 'New to PROJECT 404?'}</span>
              <button type="button" onClick={() => { setMode(mode === 'sign-up' ? 'sign-in' : 'sign-up'); setError(''); setMessage('') }}>
                {mode === 'sign-up' ? 'Sign in' : 'Create an account'}
              </button>
            </>
          ) : null}
        </div>
        <p className="auth-privacy">Your account is secured by Supabase Auth. Community and project data syncs to your configured Supabase project; direct messages stay on this device.</p>
      </section>
    </main>
  )
}

export default AuthScreen
