/** Visual cat variant — only default for now; add breeds/types later */
export type CatKindId = 'default'

export type StudySettings = {
  setupComplete: boolean
  cameraConsent: boolean
  windowControlConsent: boolean
  catKind: CatKindId
  allowedApps: string[]
  /** Deprecated — kept for JSON migration only; not used in UI */
  allowedSites: string[]
  studySessionActive: boolean
}
