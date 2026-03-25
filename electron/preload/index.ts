import { contextBridge, ipcRenderer } from 'electron'
import type { StudySettings } from '../types'

contextBridge.exposeInMainWorld('studyBuddy', {
  getSettings: (): Promise<StudySettings> => ipcRenderer.invoke('settings:get'),
  saveSettings: (s: Partial<StudySettings>): Promise<StudySettings> =>
    ipcRenderer.invoke('settings:save', s),
  getForegroundApp: (): Promise<{ name: string }> => ipcRenderer.invoke('foreground:get'),
  listRunningApplications: (): Promise<{ apps: string[]; error?: string }> =>
    ipcRenderer.invoke('apps:list-running'),
  minimizeFrontmost: (): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('window:minimize-frontmost'),
  openAccessibilitySettings: (): Promise<void> => ipcRenderer.invoke('shell:open-accessibility'),
  startStudySession: (): Promise<StudySettings> => ipcRenderer.invoke('study:start'),
  stopStudySession: (): Promise<StudySettings> => ipcRenderer.invoke('study:stop'),
  getPetWorkArea: (): Promise<{
    workArea: { x: number; y: number; width: number; height: number }
    windowWidth: number
    windowHeight: number
    windowX: number
    windowY: number
  }> => ipcRenderer.invoke('pet:get-work-area'),
  animatePetTo: (x: number, y: number, rush?: boolean): Promise<void> =>
    ipcRenderer.invoke('pet:animate-to', x, y, Boolean(rush)),
  cancelPetMove: (): Promise<void> => ipcRenderer.invoke('pet:cancel-move'),
  setPetMousePassthrough: (passthrough: boolean): Promise<void> =>
    ipcRenderer.invoke('pet:set-mouse-passthrough', passthrough),
  onDistracted: (cb: (payload: { appName: string }) => void) => {
    const listener = (_: Electron.IpcRendererEvent, p: { appName: string }) => cb(p)
    ipcRenderer.on('enforcement:distracted', listener)
    return () => ipcRenderer.removeListener('enforcement:distracted', listener)
  },
  onPetMoveEvents: (handlers: {
    onStart?: (payload: { gait: 'walk' | 'run'; towardRight: boolean }) => void
    onStride?: (payload: { phase: number; towardRight: boolean }) => void
    onEnd?: () => void
  }) => {
    const onStart = (_: Electron.IpcRendererEvent, p: { gait: 'walk' | 'run'; towardRight: boolean }) =>
      handlers.onStart?.(p)
    const onStride = (_: Electron.IpcRendererEvent, p: { phase: number; towardRight: boolean }) =>
      handlers.onStride?.(p)
    const onEnd = () => handlers.onEnd?.()
    ipcRenderer.on('pet:locomotion-start', onStart)
    ipcRenderer.on('pet:stride', onStride)
    ipcRenderer.on('pet:locomotion-end', onEnd)
    return () => {
      ipcRenderer.removeListener('pet:locomotion-start', onStart)
      ipcRenderer.removeListener('pet:stride', onStride)
      ipcRenderer.removeListener('pet:locomotion-end', onEnd)
    }
  }
})
