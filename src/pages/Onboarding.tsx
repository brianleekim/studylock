import { useCallback, useEffect, useMemo, useState } from 'react'
import type { StudySettings } from '../../electron/types'

type Step = 0 | 1 | 2 | 3

function normKey(s: string) {
  return s.trim().toLowerCase()
}

export function Onboarding() {
  const [step, setStep] = useState<Step>(0)
  const [catKind] = useState<'default'>('default')
  const [allowedApps, setAllowedApps] = useState<string[]>([])
  const [runningApps, setRunningApps] = useState<string[]>([])
  const [appsLoading, setAppsLoading] = useState(false)
  const [appsError, setAppsError] = useState<string | null>(null)
  const [appFilter, setAppFilter] = useState('')
  const [windowConsent, setWindowConsent] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    void window.studyBuddy.getSettings().then((s: StudySettings) => {
      if (s.allowedApps?.length) setAllowedApps([...s.allowedApps])
      setWindowConsent(s.windowControlConsent)
    })
  }, [])

  const refreshRunningApps = useCallback(async () => {
    setAppsLoading(true)
    setAppsError(null)
    try {
      const { apps, error } = await window.studyBuddy.listRunningApplications()
      if (error) setAppsError(error)
      setRunningApps(apps)
    } finally {
      setAppsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (step !== 2) return
    void refreshRunningApps()
  }, [step, refreshRunningApps])

  const displayAppNames = useMemo(() => {
    const map = new Map<string, string>()
    for (const a of runningApps) {
      const k = normKey(a)
      if (!k) continue
      if (!map.has(k)) map.set(k, a.trim())
    }
    for (const a of allowedApps) {
      const k = normKey(a)
      if (!k) continue
      if (!map.has(k)) map.set(k, a.trim())
    }
    return Array.from(map.values()).sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: 'base' })
    )
  }, [runningApps, allowedApps])

  const filteredAppNames = useMemo(() => {
    const q = appFilter.trim().toLowerCase()
    if (!q) return displayAppNames
    return displayAppNames.filter((n) => n.toLowerCase().includes(q))
  }, [displayAppNames, appFilter])

  const isAllowed = (name: string) => {
    const k = normKey(name)
    return allowedApps.some((a) => normKey(a) === k)
  }

  const toggleApp = (name: string, checked: boolean) => {
    const k = normKey(name)
    setAllowedApps((prev) => {
      if (checked) {
        if (prev.some((a) => normKey(a) === k)) return prev
        return [...prev, name.trim()]
      }
      return prev.filter((a) => normKey(a) !== k)
    })
  }

  const persistPartial = async () => {
    await window.studyBuddy.saveSettings({
      catKind,
      allowedApps,
      windowControlConsent: windowConsent,
      cameraConsent: false
    })
  }

  const finish = async () => {
    setSaving(true)
    try {
      await persistPartial()
      await window.studyBuddy.saveSettings({
        setupComplete: true,
        cameraConsent: false,
        windowControlConsent: windowConsent,
        studySessionActive: true
      })
      await window.studyBuddy.startStudySession()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        padding: '28px 24px 40px',
        maxWidth: 480,
        margin: '0 auto',
        background: 'linear-gradient(165deg, #141824 0%, #0f1115 45%)'
      }}
    >
      <header style={{ marginBottom: 24 }}>
        <h1 style={{ margin: 0, fontSize: 22, letterSpacing: -0.02 }}>Study Buddy</h1>
        <p style={{ margin: '8px 0 0', color: '#9aa0a6', fontSize: 14, lineHeight: 1.5 }}>
          A tiny desktop pet that nudges you back when attention drifts.
        </p>
      </header>

      {step === 0 && (
        <section>
          <h2 style={{ fontSize: 16 }}>How it works</h2>
          <ul style={{ color: '#c4c7cc', fontSize: 14, lineHeight: 1.6, paddingLeft: 18 }}>
            <li>You pick which apps count as study-safe.</li>
            <li>
              With your permission, Study Buddy can minimize a window that is not on your list (needs
              Accessibility on macOS).
            </li>
          </ul>
          <button
            type="button"
            onClick={() => setStep(1)}
            style={{
              marginTop: 20,
              width: '100%',
              padding: '12px 16px',
              borderRadius: 10,
              border: 'none',
              background: 'linear-gradient(135deg, #6c5ce7, #a29bfe)',
              color: '#fff',
              fontWeight: 600
            }}
          >
            Set up
          </button>
        </section>
      )}

      {step === 1 && (
        <section>
          <h2 style={{ fontSize: 16 }}>Cat type</h2>
          <p style={{ fontSize: 13, color: '#9aa0a6', lineHeight: 1.5, marginTop: 10 }}>
            You&apos;re using the default Study Buddy cat for now. We&apos;ll add more breeds and looks
            here later.
          </p>
          <div
            style={{
              marginTop: 16,
              padding: '14px 16px',
              borderRadius: 10,
              border: '1px solid #3d4152',
              background: '#151720',
              color: '#c4c7cc',
              fontSize: 14
            }}
          >
            Current: <strong style={{ color: '#e8eaed' }}>Default cat</strong>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
            <button
              type="button"
              onClick={() => setStep(0)}
              style={{
                flex: 1,
                padding: 10,
                borderRadius: 10,
                border: '1px solid #333',
                background: 'transparent',
                color: '#aaa'
              }}
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => setStep(2)}
              style={{
                flex: 1,
                padding: 10,
                borderRadius: 10,
                border: 'none',
                background: '#6c5ce7',
                color: '#fff',
                fontWeight: 600
              }}
            >
              Next
            </button>
          </div>
        </section>
      )}

      {step === 2 && (
        <section>
          <h2 style={{ fontSize: 16 }}>Allowed apps</h2>
          <p style={{ fontSize: 13, color: '#9aa0a6', lineHeight: 1.5 }}>
            We list apps Spotlight can see plus readable folders under Applications (and what&apos;s
            running, if Accessibility allows). Check each app you want to keep using while studying.
            Leave none checked to allow everything.
          </p>
          <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={appsLoading}
              onClick={() => void refreshRunningApps()}
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                border: '1px solid #444',
                background: '#1a1c24',
                color: '#c4c7cc',
                opacity: appsLoading ? 0.6 : 1
              }}
            >
              {appsLoading ? 'Loading…' : 'Refresh list'}
            </button>
            <button
              type="button"
              onClick={() => void window.studyBuddy.openAccessibilitySettings()}
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                border: '1px solid #444',
                background: '#1a1c24',
                color: '#c4c7cc'
              }}
            >
              Accessibility settings
            </button>
          </div>
          {appsError && (
            <p style={{ fontSize: 12, color: '#ff8a80', marginTop: 10, lineHeight: 1.4 }}>{appsError}</p>
          )}
          <input
            type="search"
            placeholder="Filter apps…"
            value={appFilter}
            onChange={(e) => setAppFilter(e.target.value)}
            style={{
              width: '100%',
              marginTop: 12,
              padding: '10px 12px',
              borderRadius: 10,
              border: '1px solid #333',
              background: '#11141c',
              color: '#e8eaed'
            }}
          />
          <div
            style={{
              marginTop: 10,
              maxHeight: 280,
              overflowY: 'auto',
              borderRadius: 10,
              border: '1px solid #333',
              background: '#11141c'
            }}
          >
            {filteredAppNames.length === 0 && !appsLoading ? (
              <p style={{ margin: 14, fontSize: 13, color: '#9aa0a6' }}>
                No apps yet — tap Refresh list (first load can take a few seconds on macOS).
              </p>
            ) : (
              filteredAppNames.map((name) => (
                <label
                  key={normKey(name)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 12px',
                    borderBottom: '1px solid #1e2230',
                    cursor: 'pointer',
                    fontSize: 14,
                    color: '#e8eaed'
                  }}
                >
                  <input
                    type="checkbox"
                    checked={isAllowed(name)}
                    onChange={(e) => toggleApp(name, e.target.checked)}
                  />
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
                </label>
              ))
            )}
          </div>
          <p style={{ fontSize: 12, color: '#6f737c', marginTop: 8 }}>
            Selected: {allowedApps.length} · Showing {filteredAppNames.length} of {displayAppNames.length}
          </p>

          <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
            <button
              type="button"
              onClick={() => setStep(1)}
              style={{
                flex: 1,
                padding: 10,
                borderRadius: 10,
                border: '1px solid #333',
                background: 'transparent',
                color: '#aaa'
              }}
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              style={{
                flex: 1,
                padding: 10,
                borderRadius: 10,
                border: 'none',
                background: '#6c5ce7',
                color: '#fff',
                fontWeight: 600
              }}
            >
              Next
            </button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section>
          <h2 style={{ fontSize: 16 }}>Permissions</h2>
          <label
            style={{
              display: 'flex',
              gap: 12,
              alignItems: 'flex-start',
              marginTop: 16,
              fontSize: 14,
              lineHeight: 1.5,
              cursor: 'pointer'
            }}
          >
            <input
              type="checkbox"
              checked={windowConsent}
              onChange={(e) => setWindowConsent(e.target.checked)}
              style={{ marginTop: 4 }}
            />
            <span>
              <strong>Window control</strong> — Study Buddy may minimize the frontmost window when it is
              not on your allowed list. macOS requires Accessibility; Windows may prompt for related
              permissions.
            </span>
          </label>
          <button
            type="button"
            onClick={() => void window.studyBuddy.openAccessibilitySettings()}
            style={{
              marginTop: 16,
              width: '100%',
              padding: '10px 12px',
              borderRadius: 10,
              border: '1px solid #444',
              background: '#1a1c24',
              color: '#c4c7cc'
            }}
          >
            Open Accessibility settings
          </button>
          <p style={{ fontSize: 12, color: '#6f737c', marginTop: 12, lineHeight: 1.5 }}>
            Nothing leaves your computer in this prototype.
          </p>
          <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
            <button
              type="button"
              onClick={() => setStep(2)}
              style={{
                flex: 1,
                padding: 10,
                borderRadius: 10,
                border: '1px solid #333',
                background: 'transparent',
                color: '#aaa'
              }}
            >
              Back
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void finish()}
              style={{
                flex: 1,
                padding: 10,
                borderRadius: 10,
                border: 'none',
                background: saving ? '#444' : '#2ecc71',
                color: '#fff',
                fontWeight: 600
              }}
            >
              {saving ? 'Starting…' : 'Start study session'}
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
