/// <reference types="vite/client" />

import type { StudySettings } from '../electron/types'

export {}

declare module 'react' {
  interface CSSProperties {
    WebkitAppRegion?: 'drag' | 'no-drag'
  }
}

declare global {
  interface Window {
    studyBuddy: {
      getSettings: () => Promise<StudySettings>
      saveSettings: (s: Partial<StudySettings>) => Promise<StudySettings>
      getForegroundApp: () => Promise<{ name: string }>
      listRunningApplications: () => Promise<{ apps: string[]; error?: string }>
      minimizeFrontmost: () => Promise<{ ok: boolean; error?: string }>
      openAccessibilitySettings: () => Promise<void>
      startStudySession: () => Promise<StudySettings>
      stopStudySession: () => Promise<StudySettings>
      onDistracted: (cb: (payload: { appName: string }) => void) => () => void
      getPetWorkArea: () => Promise<{
        workArea: { x: number; y: number; width: number; height: number }
        windowWidth: number
        windowHeight: number
        windowX: number
        windowY: number
      }>
      animatePetTo: (x: number, y: number, rush?: boolean) => Promise<void>
      cancelPetMove: () => Promise<void>
      setPetMousePassthrough: (passthrough: boolean) => Promise<void>
      onPetMoveEvents: (handlers: {
        onStart?: (payload: { gait: 'walk' | 'run'; towardRight: boolean }) => void
        onStride?: (payload: { phase: number; towardRight: boolean }) => void
        onEnd?: () => void
      }) => () => void
    }
  }
}
