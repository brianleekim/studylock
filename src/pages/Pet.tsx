import { useEffect, useMemo, useRef, useState } from 'react'
import type { CatKindId } from '../../electron/types'
import {
  PixelCat,
  type CatActivity,
  type CatLocomotion,
  type CatMood
} from '../components/PixelCat'
// Vision / MediaPipe: stub hook — restore camera + real `useFaceAttention` when revisiting.
import { useFaceAttention } from '../hooks/useFaceAttention'

type WorkInfo = {
  workArea: { x: number; y: number; width: number; height: number }
  windowWidth: number
  windowHeight: number
  windowX: number
  windowY: number
}

/** Between wander legs — wide random range so pacing feels unpredictable */
const WANDER_GAP_MIN_MS = 1800
const WANDER_GAP_EXTRA_MS = 9000

const IDLE_MUMBLE = [
  'Hmm…',
  'Stay sharp…',
  'Study mode…',
  '*tiny purr*',
  'Books later…',
  'You got this.',
  '…focus…',
  'Nice wallpaper.',
  'Deep breath.',
  'One page at a time.',
  '*thinking*',
  'Almost break time? …No.',
  'Screen looks good.'
]

const WALK_MUMBLE = [
  'Patrol patrol…',
  'This way…',
  'Scoot…',
  'Just a stroll.',
  'Hmm, corners.',
  'Tiny steps…',
  'NPC life…',
  'Off we go…'
]

const WANDER_ACTIVITIES: CatActivity[] = [
  'yawn',
  'coffee',
  'sleepy',
  'stretch',
  'wiggle',
  'nod',
  'paw_wave',
  'book'
]

/** Random X along the bottom of the work area (dock window bottom to screen bottom). */
function pickRandomWanderPoint(info: WorkInfo): { x: number; y: number } {
  const { workArea: wa, windowWidth: ww, windowHeight: wh } = info
  const m = 16
  const minX = wa.x + m
  const maxX = wa.x + wa.width - ww - m
  const spanX = Math.max(0, maxX - minX)
  const dockY = wa.y + wa.height - wh - m
  const minYDocked = Math.max(wa.y + m, dockY)
  const x = minX + (spanX <= 0 ? 0 : Math.random() * spanX)
  const y = minYDocked
  return { x: Math.round(x), y: Math.round(y) }
}

/** Horizontal center on the bottom rail — where the pet runs when distracted. */
function workAreaBottomCenterForWindow(info: WorkInfo): { x: number; y: number } {
  const { workArea: wa, windowWidth: ww, windowHeight: wh } = info
  const m = 16
  const minX = wa.x + m
  const maxX = wa.x + wa.width - ww - m
  const cx = Math.round((minX + maxX) / 2)
  const y = Math.round(Math.max(wa.y + m, wa.y + wa.height - wh - m))
  return { x: cx, y }
}

export function Pet() {
  const [catKind, setCatKind] = useState<CatKindId>('default')
  const [frame, setFrame] = useState(0)
  // Vision off — was: cameraConsent, MediaStream, streamError, getUserMedia, hidden <video>
  const [distractedPulse, setDistractedPulse] = useState(0)
  const [activity, setActivity] = useState<CatActivity>('none')
  const [locomotion, setLocomotion] = useState<CatLocomotion>('idle')
  const [stridePhase, setStridePhase] = useState(0)
  const [strideTowardRight, setStrideTowardRight] = useState(false)
  const [thought, setThought] = useState<string | null>(null)

  const stressedRef = useRef(false)
  const locomotionRef = useRef<CatLocomotion>('idle')
  /** True while sprinting to center after enforcement:distracted (blocks patrol / avoids canceling this move). */
  const rushLockRef = useRef(false)
  const { state } = useFaceAttention(false, null)

  const stressed = state.lookingAway || distractedPulse > 0
  stressedRef.current = stressed
  locomotionRef.current = locomotion

  useEffect(() => {
    let id = requestAnimationFrame(function loop() {
      setFrame((f) => (f + 1) % 10_000)
      id = requestAnimationFrame(loop)
    })
    return () => cancelAnimationFrame(id)
  }, [])

  useEffect(() => {
    void window.studyBuddy.getSettings().then((s) => {
      setCatKind(s.catKind ?? 'default')
    })
  }, [])

  /** Clicks pass through transparent areas; cat + controls capture (requires forward: true in main). */
  useEffect(() => {
    let scheduled = 0
    const flush = (clientX: number, clientY: number) => {
      const el = document.elementFromPoint(clientX, clientY)
      const hit = el?.closest('[data-pet-mouse-hit]')
      void window.studyBuddy.setPetMousePassthrough(!hit)
    }
    const onMove = (e: MouseEvent) => {
      if (scheduled) cancelAnimationFrame(scheduled)
      scheduled = requestAnimationFrame(() => {
        scheduled = 0
        flush(e.clientX, e.clientY)
      })
    }
    const onLeave = () => void window.studyBuddy.setPetMousePassthrough(true)
    void window.studyBuddy.setPetMousePassthrough(true)
    window.addEventListener('mousemove', onMove, true)
    window.addEventListener('mouseleave', onLeave)
    return () => {
      window.removeEventListener('mousemove', onMove, true)
      window.removeEventListener('mouseleave', onLeave)
      if (scheduled) cancelAnimationFrame(scheduled)
    }
  }, [])

  useEffect(() => {
    const html = document.documentElement
    const body = document.body
    const root = document.getElementById('root')
    const prev = {
      htmlBg: html.style.backgroundColor,
      bodyBg: body.style.backgroundColor,
      rootBg: root?.style.backgroundColor ?? ''
    }
    html.style.backgroundColor = 'transparent'
    body.style.backgroundColor = 'transparent'
    if (root) root.style.backgroundColor = 'transparent'
    return () => {
      html.style.backgroundColor = prev.htmlBg
      body.style.backgroundColor = prev.bodyBg
      if (root) root.style.backgroundColor = prev.rootBg
    }
  }, [])

  /*
  const startCamera = useCallback(async () => {
    setStreamError(null)
    try {
      const ms = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 } },
        audio: false
      })
      setStream(ms)
    } catch (e) {
      setStreamError(e instanceof Error ? e.message : 'Camera blocked')
    }
  }, [])

  useEffect(() => {
    if (!cameraConsent) return
    void startCamera()
  }, [cameraConsent, startCamera])
  */

  useEffect(() => {
    const off = window.studyBuddy.onDistracted(() => {
      void (async () => {
        if (rushLockRef.current) {
          setDistractedPulse((p) => p + 1)
          return
        }
        rushLockRef.current = true
        try {
          void window.studyBuddy.cancelPetMove()
          const info = await window.studyBuddy.getPetWorkArea()
          const { x, y } = workAreaBottomCenterForWindow(info)
          await window.studyBuddy.animatePetTo(x, y, true)
        } catch {
          /* still show angry */
        } finally {
          rushLockRef.current = false
          setDistractedPulse((p) => p + 1)
        }
      })()
    })
    return () => off()
  }, [])

  useEffect(() => {
    if (distractedPulse === 0) return
    const t = window.setTimeout(() => setDistractedPulse(0), 5200)
    return () => window.clearTimeout(t)
  }, [distractedPulse])

  useEffect(() => {
    const off = window.studyBuddy.onPetMoveEvents({
      onStart: ({ gait, towardRight }) => {
        setLocomotion(gait)
        setStridePhase(0)
        setStrideTowardRight(towardRight)
        if (Math.random() < 0.44) {
          const line = WALK_MUMBLE[Math.floor(Math.random() * WALK_MUMBLE.length)]
          setThought(line)
          window.setTimeout(() => {
            setThought((t) => (t === line ? null : t))
          }, 3800 + Math.random() * 1400)
        }
      },
      onStride: ({ phase, towardRight }) => {
        setStridePhase(phase)
        setStrideTowardRight(towardRight)
      },
      onEnd: () => setLocomotion('idle')
    })
    return off
  }, [])

  useEffect(() => {
    if (stressed) return

    let cancelled = false

    const idleChatter = async () => {
      await new Promise((r) => setTimeout(r, 7000 + Math.random() * 9000))
      while (!cancelled && !stressedRef.current) {
        const gap = 15000 + Math.random() * 26000
        await new Promise((r) => setTimeout(r, gap))
        if (cancelled || stressedRef.current || rushLockRef.current || locomotionRef.current !== 'idle')
          continue
        if (Math.random() < 0.55) {
          const line = IDLE_MUMBLE[Math.floor(Math.random() * IDLE_MUMBLE.length)]
          setThought(line)
          await new Promise((r) => setTimeout(r, 2800 + Math.random() * 2200))
          if (!cancelled) setThought((t) => (t === line ? null : t))
        }
      }
    }

    void idleChatter()
    return () => {
      cancelled = true
    }
  }, [stressed])

  useEffect(() => {
    if (stressed && !rushLockRef.current) {
      void window.studyBuddy.cancelPetMove()
      setActivity('none')
      setLocomotion('idle')
      setThought(null)
    }
  }, [stressed])

  useEffect(() => {
    if (stressed) return

    let cancelled = false

    const patrolLoop = async () => {
      await new Promise((r) => setTimeout(r, 500))

      while (!cancelled && !stressedRef.current) {
        while (rushLockRef.current && !cancelled && !stressedRef.current) {
          await new Promise((r) => setTimeout(r, 50))
        }
        if (cancelled || stressedRef.current) break

        try {
          const info = await window.studyBuddy.getPetWorkArea()
          if (cancelled || stressedRef.current) break

          const dest = pickRandomWanderPoint(info)
          await window.studyBuddy.animatePetTo(dest.x, dest.y)

          if (cancelled || stressedRef.current) break
          if (Math.random() < 0.45) {
            const act = WANDER_ACTIVITIES[Math.floor(Math.random() * WANDER_ACTIVITIES.length)]
            setActivity(act)
            await new Promise((r) => setTimeout(r, 800 + Math.random() * 800))
            if (!cancelled && !stressedRef.current) setActivity('none')
          }
        } catch {
          if (!cancelled && !stressedRef.current) setActivity('none')
        }

        if (cancelled || stressedRef.current) break

        await new Promise((r) =>
          setTimeout(r, WANDER_GAP_MIN_MS + Math.random() * WANDER_GAP_EXTRA_MS)
        )
      }
    }

    void patrolLoop()

    return () => {
      cancelled = true
    }
  }, [stressed])

  const mood: CatMood = useMemo(() => {
    if (distractedPulse > 0 && frame % 40 < 20) return 'pull'
    // When vision returns: also treat `state.lookingAway` as distracted
    if (state.lookingAway || distractedPulse > 0) return 'angry'
    return 'idle'
  }, [state.lookingAway, distractedPulse, frame])

  const displayActivity: CatActivity = stressed ? 'none' : activity
  const displayLocomotion: CatLocomotion = stressed ? 'idle' : locomotion

  const giant = stressed
  const showFocusBanner = distractedPulse > 0 || state.lookingAway

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        background: 'transparent',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        paddingBottom: 8,
        overflow: 'visible',
        pointerEvents: 'none',
        boxSizing: 'border-box'
      }}
    >
      {/*
      <video
        ref={videoRef}
        playsInline
        muted
        style={{
          position: 'absolute',
          width: 1,
          height: 1,
          opacity: 0,
          pointerEvents: 'none'
        }}
      />
      */}

      <div
        data-pet-mouse-hit="1"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'flex-end',
          height: '100%',
          width: '100%',
          maxWidth: '100%',
          WebkitAppRegion: 'drag',
          pointerEvents: 'auto',
          touchAction: 'none',
          boxSizing: 'border-box',
          paddingBottom: 4
        }}
      >
        {showFocusBanner && (
          <div
            style={{
              flexShrink: 0,
              marginBottom: 52,
              background: '#1a1a2e',
              border: '3px solid #f5f5f5',
              color: '#ff6b6b',
              fontFamily: 'ui-monospace, monospace',
              fontSize: 13,
              fontWeight: 800,
              padding: '10px 16px',
              imageRendering: 'pixelated',
              boxShadow: '4px 4px 0 #000',
              whiteSpace: 'nowrap',
              zIndex: 50,
              WebkitFontSmoothing: 'antialiased',
              filter: 'drop-shadow(0 0 6px rgba(0,0,0,0.9))',
              pointerEvents: 'none'
            }}
          >
            FOCUS!!!
          </div>
        )}

        <div
          style={{
            position: 'relative',
            transform: giant ? 'scale(1.88) translateY(-2px)' : 'scale(1)',
            transformOrigin: 'bottom center',
            transition: 'transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1)',
            overflow: 'visible'
          }}
        >
          {thought && !giant && (
            <div
              style={{
                position: 'absolute',
                left: '50%',
                top: -44,
                transform: 'translateX(-50%)',
                background: 'rgba(28,30,42,0.94)',
                border: '2px solid #7a7f94',
                color: '#d8dae6',
                fontFamily: 'ui-monospace, monospace',
                fontSize: 10,
                fontWeight: 600,
                padding: '6px 10px',
                borderRadius: 10,
                maxWidth: 200,
                textAlign: 'center',
                lineHeight: 1.35,
                pointerEvents: 'none',
                zIndex: 3,
                boxShadow: '0 2px 8px rgba(0,0,0,0.35)'
              }}
            >
              {thought}
            </div>
          )}

          <div style={{ width: 168, height: 200, overflow: 'visible' }}>
            <PixelCat
              catKind={catKind}
              mood={mood}
              activity={displayActivity}
              frame={frame}
              locomotion={displayLocomotion}
              stridePhase={stridePhase}
              strideTowardRight={strideTowardRight}
            />
          </div>
        </div>
      </div>

      <div
        data-pet-mouse-hit="1"
        style={{
          position: 'fixed',
          bottom: 4,
          right: 4,
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          alignItems: 'flex-end',
          WebkitAppRegion: 'no-drag',
          pointerEvents: 'auto'
        }}
      >
        {/*
        {streamError && (
          <button type="button" onClick={() => void startCamera()} ...>Retry camera</button>
        )}
        {state.error && <span>...</span>}
        */}
        <button
          type="button"
          onClick={() => void window.studyBuddy.stopStudySession()}
          style={{
            fontSize: 10,
            padding: '4px 8px',
            borderRadius: 6,
            border: '1px solid rgba(255,255,255,0.2)',
            background: 'rgba(15,15,22,0.7)',
            color: '#ddd'
          }}
        >
          End study
        </button>
      </div>
    </div>
  )
}
