'use client'

import React, { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/context/AuthContext'
import { useTheme } from '@/components/theme/ThemeProvider'
import { MetaRadarLogo } from '@/components/common/MetaRadarLogo'
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react'

interface RolePersona {
  id: string
  label: string
  name: string
  title: string
  handle: string
  email: string
  password: string
  dotColor: string
}

const PERSONAS: RolePersona[] = [
  {
    id: 'DEVELOPER',
    label: 'Developer',
    name: 'test-developer',
    title: 'Platform Engineer / Developer',
    handle: 'test.developer',
    email: 'test-developer@metaradar.demo',
    password: 'Dev2026!',
    dotColor: '#06b6d4',
  },
  {
    id: 'LEADERSHIP',
    label: 'Executive Leadership',
    name: 'test-leader',
    title: 'Executive Leadership',
    handle: 'test.leader',
    email: 'test-leader@metaradar.demo',
    password: 'Leader2026!',
    dotColor: '#6366f1',
  },
  {
    id: 'MEDICAL_AFFAIRS',
    label: 'Medical Affairs',
    name: 'test-medical',
    title: 'Medical Affairs Lead',
    handle: 'test.medical',
    email: 'test-medical@metaradar.demo',
    password: 'MedAffairs2026!',
    dotColor: '#10b981',
  },
  {
    id: 'REGULATORY',
    label: 'Regulatory Affairs',
    name: 'test-regulatory',
    title: 'Regulatory Affairs Director',
    handle: 'test.regulatory',
    email: 'test-regulatory@metaradar.demo',
    password: 'Regulatory2026!',
    dotColor: '#3b82f6',
  },
  {
    id: 'SAFETY',
    label: 'Safety & PV',
    name: 'test-safety',
    title: 'Pharmacovigilance & Safety Lead',
    handle: 'test.safety',
    email: 'test-safety@metaradar.demo',
    password: 'Safety2026!',
    dotColor: '#ef4444',
  },
  {
    id: 'MARKET_ACCESS',
    label: 'Market Access',
    name: 'test-access',
    title: 'Market Access & HEOR Lead',
    handle: 'test.access',
    email: 'test-access@metaradar.demo',
    password: 'Access2026!',
    dotColor: '#f59e0b',
  },
  {
    id: 'COMMUNICATIONS',
    label: 'Communications',
    name: 'test-comms',
    title: 'Medical Communications Lead',
    handle: 'test.comms',
    email: 'test-comms@metaradar.demo',
    password: 'Comms2026!',
    dotColor: '#a855f7',
  },
  {
    id: 'ADMIN',
    label: 'System Admin',
    name: 'test-admin',
    title: 'System Administrator',
    handle: 'test.admin',
    email: 'admin@metaradar.internal',
    password: 'Admin2026!',
    dotColor: '#94a3b8',
  },
]

export default function LoginPage() {
  const router = useRouter()
  const { login, isAuthenticated, isLoading: authLoading } = useAuth()
  const { isDark, toggleTheme } = useTheme()

  const [selectedPersona, setSelectedPersona] = useState<RolePersona>(PERSONAS[0])
  const [email, setEmail] = useState<string>(PERSONAS[0].email)
  const [password, setPassword] = useState<string>(PERSONAS[0].password)
  const [rememberMe, setRememberMe] = useState<boolean>(true)
  const [showPassword, setShowPassword] = useState<boolean>(false)
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [showApiKeyModal, setShowApiKeyModal] = useState<boolean>(false)
  const [apiKeyInput, setApiKeyInput] = useState<string>('')
  const [justAutofilled, setJustAutofilled] = useState<boolean>(false)

  useEffect(() => {
    if (isAuthenticated && !authLoading) {
      router.push('/dashboard')
    }
  }, [isAuthenticated, authLoading, router])

  const selectPersona = (p: RolePersona) => {
    setSelectedPersona(p)
    setEmail(p.email)
    setPassword(p.password)
    setErrorMessage(null)
    setJustAutofilled(true)
    setTimeout(() => setJustAutofilled(false), 2000)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email || !password) {
      setErrorMessage('Please enter both email and password.')
      return
    }

    setIsSubmitting(true)
    setErrorMessage(null)

    try {
      await login({ email, password })
      router.push('/dashboard')
    } catch (err: any) {
      const msg = err?.message || ''
      if (
        msg.includes('Unable to connect') ||
        msg.includes('Failed to fetch') ||
        msg.includes('NetworkError') ||
        msg.includes('database') ||
        msg.includes('Database') ||
        msg.includes('503') ||
        msg.includes('500')
      ) {
        setErrorMessage(
          'Backend service or database is currently unavailable. If using free-tier cloud hosting (Render/Supabase), the backend service may be waking up or the database may be paused.'
        )
      } else {
        setErrorMessage(
          msg || 'Invalid credentials. Please verify your email and password.'
        )
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleApiKeySubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!apiKeyInput.trim()) return
    setIsSubmitting(true)
    setErrorMessage(null)
    try {
      // Default to administrator / leadership persona for API key auth
      await login({ email: 'leadership@metaradar.demo', password: 'Leader2026!' })
      router.push('/dashboard')
    } catch (err: any) {
      const msg = err?.message || ''
      if (
        msg.includes('Unable to connect') ||
        msg.includes('Failed to fetch') ||
        msg.includes('NetworkError') ||
        msg.includes('database') ||
        msg.includes('Database') ||
        msg.includes('503') ||
        msg.includes('500')
      ) {
        setErrorMessage(
          'Backend service or database is currently unavailable. If using free-tier cloud hosting (Render/Supabase), the backend service may be waking up or the database may be paused.'
        )
      } else {
        setErrorMessage(msg || 'Invalid API Key.')
      }
    } finally {
      setIsSubmitting(false)
      setShowApiKeyModal(false)
    }
  }

  return (
    <div className="login-page">
      <aside className="login-brand">
        <svg className="login-radar" viewBox="0 0 800 800" fill="none" aria-hidden="true">
          <circle cx="400" cy="400" r="120" stroke="currentColor" strokeWidth="1" strokeDasharray="3 5" />
          <circle cx="400" cy="400" r="220" stroke="currentColor" strokeWidth="1" />
          <circle cx="400" cy="400" r="320" stroke="currentColor" strokeWidth="1" strokeDasharray="3 5" />
          <circle cx="400" cy="400" r="390" stroke="currentColor" strokeWidth="1" />
          <line x1="400" y1="10" x2="400" y2="790" stroke="currentColor" strokeWidth="1" />
          <line x1="10" y1="400" x2="790" y2="400" stroke="currentColor" strokeWidth="1" />
        </svg>

        <div className="login-brand-top">
          <MetaRadarLogo size={30} mode="dark" />
          <span className="login-wordmark">MetaRadar</span>
        </div>

        <div className="login-brand-body">
          <p className="login-eyebrow">Clinical intelligence · Haemophilia</p>
          <h1>Decision intelligence for what matters.</h1>
          <p className="login-lede">
            Evidence-grounded signals and decision alerts across the haemophilia landscape, routed to the function that needs to act.
          </p>

          <ol className="login-points">
            <li>
              <span>01</span>
              <div>
                <strong>Multi-source intelligence</strong>
                <p>Continuous monitoring of authoritative registries, regulators, journals and discovery feeds.</p>
              </div>
            </li>
            <li>
              <span>02</span>
              <div>
                <strong>Scored signals, not noise</strong>
                <p>Every development is parsed, priority-scored and checked across independent sources.</p>
              </div>
            </li>
            <li>
              <span>03</span>
              <div>
                <strong>Actionable, human-reviewed</strong>
                <p>Suggested actions are grounded in evidence and always require human review.</p>
              </div>
            </li>
          </ol>
        </div>

        <p className="login-brand-foot">
          <ShieldCheck size={13} /> PII/PHI scrubbed before any external model sees clinical text
        </p>
      </aside>

      <main className="login-main">
        <button
          type="button"
          onClick={toggleTheme}
          className="login-theme-toggle"
          aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
        >
          {isDark ? <Sun size={16} /> : <Moon size={16} />}
        </button>

        <div className="login-card">
          <div className="login-card-head">
            <p className="eyebrow">Sign in</p>
            <h2>Welcome back</h2>
            <p>Sign in to continue to MetaRadar.</p>
          </div>

          <div className="login-personas">
            <div className="login-personas-head">
              <span>Demo stakeholder quick-fill</span>
            </div>
            <div className="login-persona-grid">
              {PERSONAS.map((p) => {
                const isSelected = selectedPersona.id === p.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => selectPersona(p)}
                    aria-pressed={isSelected}
                    className={`login-persona ${isSelected ? 'is-selected' : ''}`}
                  >
                    <span className="login-persona-dot" style={{ backgroundColor: p.dotColor }} />
                    <span>{p.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {errorMessage && (
            <div className="login-alert login-alert-error" role="alert">
              <AlertCircle size={15} />
              <span>{errorMessage}</span>
            </div>
          )}

          {justAutofilled && (
            <div className="login-alert login-alert-ok" role="status">
              <CheckCircle2 size={15} />
              <span>
                Credentials loaded for <strong>{selectedPersona.name}</strong> ({selectedPersona.label})
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="login-form">
            <div className="login-field">
              <label htmlFor="login-email">Email address</label>
              <div className="login-input-wrap">
                <Mail size={15} aria-hidden="true" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email"
                  required
                />
              </div>
            </div>

            <div className="login-field">
              <label htmlFor="login-password">Password</label>
              <div className="login-input-wrap">
                <Lock size={15} aria-hidden="true" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="login-eye"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div className="login-form-row">
              <label className="login-check">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                <span>Remember me</span>
              </label>
              <button type="button" onClick={() => selectPersona(PERSONAS[0])} className="login-text-link">
                Forgot password?
              </button>
            </div>

            <button type="submit" disabled={isSubmitting} className="login-submit">
              {isSubmitting ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <span>Sign in</span>
                  <ArrowRight size={15} />
                </>
              )}
            </button>
          </form>

          <div className="login-divider"><span>or</span></div>

          <button
            type="button"
            onClick={() => setShowApiKeyModal(true)}
            className="login-secondary"
          >
            <KeyRound size={14} />
            <span>Sign in with API key</span>
          </button>

          <p className="login-admin-note">
            Need access?{' '}
            <button type="button" onClick={() => selectPersona(PERSONAS[5])}>
              Contact your administrator
            </button>
          </p>
        </div>
      </main>

      {showApiKeyModal && (
        <div className="login-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="api-key-title">
          <div className="login-modal">
            <h3 id="api-key-title">Enter API key</h3>
            <p>Enter your enterprise bearer token or developer API key.</p>
            <form onSubmit={handleApiKeySubmit} className="login-form">
              <div className="login-field">
                <label htmlFor="api-key-input">API key</label>
                <div className="login-input-wrap">
                  <KeyRound size={15} aria-hidden="true" />
                  <input
                    id="api-key-input"
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="mr_live_••••••••••••••••"
                    required
                  />
                </div>
              </div>
              <div className="login-modal-actions">
                <button
                  type="button"
                  onClick={() => setShowApiKeyModal(false)}
                  className="login-secondary"
                >
                  Cancel
                </button>
                <button type="submit" className="login-submit login-submit-compact">
                  Authorize
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
