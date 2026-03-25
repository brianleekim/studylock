import { useRef, useState } from 'react'

export type AttentionState = {
  score: number
  lookingAway: boolean
  facePresent: boolean
  error: string | null
}

/**
 * Vision / MediaPipe face attention is disabled for now.
 * Re-enable by restoring the implementation in the block comment at the bottom of this file
 * and wiring camera + `<video ref={videoRef}>` back up in `Pet.tsx`.
 */
export function useFaceAttention(_enabled: boolean, _stream: MediaStream | null) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [state] = useState<AttentionState>({
    score: 1,
    lookingAway: false,
    facePresent: false,
    error: null
  })
  return { videoRef, state }
}

/*
 * ---------- ORIGINAL MediaPipe implementation (restore when revisiting vision) ----------
 *
 * import { useCallback, useEffect, useRef, useState } from 'react'
 * import type { FaceLandmarker, FaceLandmarkerResult } from '@mediapipe/tasks-vision'
 *
 * const WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm'
 * const MODEL_PATH =
 *   'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
 *
 * const LEFT_OUTER = 33
 * const LEFT_INNER = 133
 * const RIGHT_INNER = 362
 * const RIGHT_OUTER = 263
 * const LEFT_IRIS = 468
 * const RIGHT_IRIS = 473
 *
 * function landmarkXY(lm: { x: number; y: number }, w: number, h: number) {
 *   return { x: lm.x * w, y: lm.y * h }
 * }
 *
 * function eyeT(
 *   iris: { x: number; y: number },
 *   inner: { x: number; y: number },
 *   outer: { x: number; y: number }
 * ) {
 *   const vx = outer.x - inner.x
 *   const vy = outer.y - inner.y
 *   const len2 = vx * vx + vy * vy
 *   if (len2 < 1e-6) return 0.5
 *   const t = ((iris.x - inner.x) * vx + (iris.y - inner.y) * vy) / len2
 *   return Math.max(0, Math.min(1, t))
 * }
 *
 * function analyzeLandmarks(result: FaceLandmarkerResult, w: number, h: number): number {
 *   const face = result.faceLandmarks?.[0]
 *   if (!face) return 0
 *   const L = (i: number) => landmarkXY(face[i], w, h)
 *   const tL = eyeT(L(LEFT_IRIS), L(LEFT_INNER), L(LEFT_OUTER))
 *   const tR = eyeT(L(RIGHT_IRIS), L(RIGHT_INNER), L(RIGHT_OUTER))
 *   const avg = (tL + tR) / 2
 *   const centered = 1 - Math.min(1, Math.abs(avg - 0.5) / 0.22)
 *   return centered
 * }
 *
 * export function useFaceAttention(enabled: boolean, stream: MediaStream | null) {
 *   const videoRef = useRef<HTMLVideoElement>(null)
 *   const landmarkerRef = useRef<FaceLandmarker | null>(null)
 *   const lastVideoTimeRef = useRef(-1)
 *   const [state, setState] = useState<AttentionState>({
 *     score: 1,
 *     lookingAway: false,
 *     facePresent: false,
 *     error: null
 *   })
 *   const awayStreakRef = useRef(0)
 *   const rafRef = useRef<number>(0)
 *
 *   const initLandmarker = useCallback(async () => {
 *     const { FilesetResolver, FaceLandmarker } = await import('@mediapipe/tasks-vision')
 *     const fileset = await FilesetResolver.forVisionTasks(WASM_PATH)
 *     const opts = (delegate: 'GPU' | 'CPU') => ({
 *       baseOptions: {
 *         modelAssetPath: MODEL_PATH,
 *         delegate
 *       },
 *       runningMode: 'VIDEO' as const,
 *       numFaces: 1,
 *       outputFaceBlendshapes: false,
 *       outputFacialTransformationMatrixes: false
 *     })
 *     try {
 *       landmarkerRef.current = await FaceLandmarker.createFromOptions(fileset, opts('GPU'))
 *     } catch {
 *       landmarkerRef.current = await FaceLandmarker.createFromOptions(fileset, opts('CPU'))
 *     }
 *   }, [])
 *
 *   useEffect(() => {
 *     if (!enabled || !stream) return
 *     const video = videoRef.current
 *     if (!video) return
 *     video.srcObject = stream
 *     void video.play().catch(() => {})
 *
 *     let cancelled = false
 *     void (async () => {
 *       try {
 *         await initLandmarker()
 *         if (cancelled) return
 *         setState((s) => ({ ...s, error: null }))
 *       } catch (e) {
 *         setState((s) => ({
 *           ...s,
 *           error: e instanceof Error ? e.message : 'Vision model failed to load'
 *         }))
 *       }
 *     })()
 *
 *     const tick = () => {
 *       const lm = landmarkerRef.current
 *       const v = videoRef.current
 *       if (!lm || !v || v.readyState < 2) {
 *         rafRef.current = requestAnimationFrame(tick)
 *         return
 *       }
 *       if (v.currentTime === lastVideoTimeRef.current) {
 *         rafRef.current = requestAnimationFrame(tick)
 *         return
 *       }
 *       lastVideoTimeRef.current = v.currentTime
 *       const w = v.videoWidth
 *       const h = v.videoHeight
 *       if (w === 0 || h === 0) {
 *         rafRef.current = requestAnimationFrame(tick)
 *         return
 *       }
 *       const result = lm.detectForVideo(v, performance.now())
 *       const facePresent = Boolean(result.faceLandmarks?.[0])
 *       const score = facePresent ? analyzeLandmarks(result, w, h) : 0
 *
 *       if (facePresent && score < 0.35) awayStreakRef.current += 1
 *       else awayStreakRef.current = Math.max(0, awayStreakRef.current - 1)
 *
 *       const lookingAway = awayStreakRef.current > 6
 *
 *       setState({
 *         score,
 *         lookingAway,
 *         facePresent,
 *         error: null
 *       })
 *       rafRef.current = requestAnimationFrame(tick)
 *     }
 *     rafRef.current = requestAnimationFrame(tick)
 *
 *     return () => {
 *       cancelled = true
 *       cancelAnimationFrame(rafRef.current)
 *       landmarkerRef.current?.close()
 *       landmarkerRef.current = null
 *       lastVideoTimeRef.current = -1
 *       video.srcObject = null
 *     }
 *   }, [enabled, stream, initLandmarker])
 *
 *   return { videoRef, state }
 * }
 */
