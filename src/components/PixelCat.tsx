import type { CSSProperties } from 'react'
import catWalk0 from '../assets/cat-walk-0.png'
import catWalk1 from '../assets/cat-walk-1.png'
import catWalk2 from '../assets/cat-walk-2.png'
import catWalk3 from '../assets/cat-walk-3.png'
import catAngry0 from '../assets/cat-angry-0.png'
import catAngry1 from '../assets/cat-angry-1.png'
import catAngry2 from '../assets/cat-angry-2.png'
import catAngry3 from '../assets/cat-angry-3.png'
import type { CatKindId } from '../../electron/types'

export type CatMood = 'idle' | 'happy' | 'angry' | 'pull'
export type CatLocomotion = 'idle' | 'walk' | 'run'
export type CatActivity =
  | 'none'
  | 'yawn'
  | 'coffee'
  | 'sleepy'
  | 'stretch'
  | 'wiggle'
  | 'nod'
  | 'paw_wave'
  | 'book'

const WALK_FRAMES = [catWalk0, catWalk1, catWalk2, catWalk3]
const ANGRY_FRAMES = [catAngry0, catAngry1, catAngry2, catAngry3]

/** Angry loop: a bit faster than idle mumble so the 4 cels read as motion */
const ANGRY_FRAME_TICKS = 32

type Props = {
  /** Reserved for future cat variants; current art ignores this */
  catKind?: CatKindId
  mood: CatMood
  activity: CatActivity
  frame: number
  locomotion?: CatLocomotion
  stridePhase?: number
  /** Horizontal move direction from main process; walk art faces left, so we mirror when moving right. */
  strideTowardRight?: boolean
}

/** Idle: `cat-walk-1` (standing). Walk/run: full `cat-walk-*` cycle + stride IPC. Distracted: `cat-angry-*` via `frame`. */
export function PixelCat(props: Props) {
  const {
    mood,
    activity,
    frame,
    locomotion = 'idle',
    stridePhase = 0,
    strideTowardRight = false
  } = props

  const useAngryCycle = mood === 'angry' || mood === 'pull'
  const useWalkCycle =
    (locomotion === 'walk' || locomotion === 'run') && !useAngryCycle

  const angryPhase = Math.floor(frame / ANGRY_FRAME_TICKS) % 4

  const spriteSrc = useAngryCycle
    ? ANGRY_FRAMES[angryPhase]
    : useWalkCycle
      ? WALK_FRAMES[((stridePhase % 4) + 4) % 4]
      : catWalk1

  const mirrorWalk = useWalkCycle && strideTowardRight
  const flipX = mirrorWalk ? -1 : 1

  let translateX = 0
  let translateY = 0
  let rotateDeg = 0
  let scaleY = 1

  if (useWalkCycle) {
    const amp = locomotion === 'run' ? 2 : 1
    translateY += Math.sin((stridePhase * Math.PI) / 2) * amp
  }

  if (mood === 'pull') {
    translateX += Math.sin(frame / 5) * 4
  }

  if (mood !== 'angry' && activity === 'wiggle') {
    translateX += Math.sin(frame / 6) * 3
  }
  if (mood !== 'angry' && activity === 'stretch') {
    translateY -= 8
  }
  if (mood !== 'angry' && activity === 'nod') {
    translateY += Math.sin(frame / 5) * 3
  }
  if (mood !== 'angry' && activity === 'yawn' && Math.floor(frame / 8) % 2 === 0) {
    scaleY = 1.04
  }
  if (mood !== 'angry' && activity === 'paw_wave' && frame % 24 < 12) {
    rotateDeg = 4
  }

  const imgStyle: CSSProperties = {
    maxWidth: '100%',
    maxHeight: '100%',
    width: 'auto',
    height: 'auto',
    objectFit: 'contain',
    imageRendering: 'pixelated',
    transform: `translate(${translateX}px, ${translateY}px) rotate(${rotateDeg}deg) scale(${flipX}, ${scaleY})`,
    transformOrigin: '50% 85%',
    transition: activity === 'stretch' ? 'transform 0.2s ease-out' : undefined,
  }

  const drift = Math.round(Math.sin(frame / 20))

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
      }}
    >
      {mood !== 'angry' && activity === 'sleepy' && (
        <div
          style={{
            position: 'absolute',
            top: '6%',
            left: '50%',
            transform: `translateX(calc(-50% + ${drift}px))`,
            display: 'flex',
            gap: 6,
            fontFamily: 'ui-monospace, monospace',
            fontWeight: 800,
            color: '#b8c5d6',
            fontSize: 13,
            pointerEvents: 'none',
            zIndex: 2,
            letterSpacing: 1,
          }}
        >
          Z Z Z
        </div>
      )}
      {mood !== 'angry' && activity === 'coffee' && (
        <span
          style={{
            position: 'absolute',
            bottom: '18%',
            left: '12%',
            fontSize: 18,
            lineHeight: 1,
            pointerEvents: 'none',
            zIndex: 2,
            filter: 'drop-shadow(0 1px 0 rgba(0,0,0,0.4))',
          }}
          aria-hidden
        >
          ☕
        </span>
      )}
      {mood !== 'angry' && activity === 'book' && (
        <span
          style={{
            position: 'absolute',
            bottom: '22%',
            right: '10%',
            fontSize: 18,
            lineHeight: 1,
            pointerEvents: 'none',
            zIndex: 2,
            filter: 'drop-shadow(0 1px 0 rgba(0,0,0,0.4))',
          }}
          aria-hidden
        >
          📖
        </span>
      )}
      <img src={spriteSrc} alt="" draggable={false} style={imgStyle} />
    </div>
  )
}
