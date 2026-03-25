import { app, BrowserWindow, ipcMain, screen, shell } from 'electron'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { StudySettings } from '../types'

const execFileAsync = promisify(execFile)

const __dirname = path.dirname(fileURLToPath(import.meta.url))

process.env.APP_ROOT = path.join(__dirname, '../..')

export const RENDERER_DIST = path.join(process.env.APP_ROOT, 'dist')
export const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL

process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL
  ? path.join(process.env.APP_ROOT, 'public')
  : RENDERER_DIST

const preload = path.join(__dirname, '../preload/index.js')
const indexHtml = path.join(RENDERER_DIST, 'index.html')

const defaultSettings: StudySettings = {
  setupComplete: false,
  cameraConsent: false,
  windowControlConsent: false,
  catKind: 'default',
  allowedApps: [],
  allowedSites: [],
  studySessionActive: false
}

function settingsPath() {
  return path.join(app.getPath('userData'), 'study-settings.json')
}

function loadSettings(): StudySettings {
  try {
    const raw = fs.readFileSync(settingsPath(), 'utf8')
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const merged: StudySettings = {
      ...defaultSettings,
      setupComplete: Boolean(parsed.setupComplete),
      cameraConsent: Boolean(parsed.cameraConsent),
      windowControlConsent: Boolean(parsed.windowControlConsent),
      catKind: 'default',
      allowedApps: Array.isArray(parsed.allowedApps) ? (parsed.allowedApps as string[]) : [],
      allowedSites: [],
      studySessionActive: Boolean(parsed.studySessionActive)
    }
    return merged
  } catch {
    return { ...defaultSettings }
  }
}

function saveSettings(s: StudySettings) {
  fs.mkdirSync(path.dirname(settingsPath()), { recursive: true })
  fs.writeFileSync(settingsPath(), JSON.stringify(s, null, 2), 'utf8')
}

let settings: StudySettings = defaultSettings

function normalizeAppToken(s: string) {
  return s.trim().toLowerCase().replace(/\.app$/i, '')
}

function isOurProcess(name: string): boolean {
  const n = normalizeAppToken(name)
  if (!n) return false
  if (n.includes('electron')) return true
  if (n.includes('study')) return true
  if (normalizeAppToken(app.getName()) && n.includes(normalizeAppToken(app.getName()))) return true
  return false
}

function isAllowedForeground(name: string): boolean {
  const n = normalizeAppToken(name)
  if (!n) return true
  if (isOurProcess(n)) return true
  if (settings.allowedApps.length === 0) return true
  if (settings.allowedApps.some((a) => n.includes(normalizeAppToken(a)) || normalizeAppToken(a).includes(n)))
    return true
  return false
}

function mergeAppNameCandidates(rawNames: string[]): string[] {
  const map = new Map<string, string>()
  for (const raw of rawNames) {
    const t = raw.trim().replace(/\.app$/i, '')
    if (!t) continue
    if (isOurProcess(t)) continue
    const k = normalizeAppToken(t)
    if (!k) continue
    const prev = map.get(k)
    if (!prev || t.length > prev.length) map.set(k, t)
  }
  return Array.from(map.values()).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' })
  )
}

function listAppBundlesInDir(dir: string): string[] {
  const out: string[] = []
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const e of entries) {
    if (!e.isDirectory() || !e.name.endsWith('.app')) continue
    const full = path.join(dir, e.name)
    try {
      fs.accessSync(full, fs.constants.R_OK)
    } catch {
      continue
    }
    out.push(e.name.replace(/\.app$/i, ''))
  }
  return out
}

async function listMacAppsViaMdfind(): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync(
      'mdfind',
      ["kMDItemContentType == 'com.apple.application-bundle'"],
      { maxBuffer: 32 * 1024 * 1024 }
    )
    const names: string[] = []
    for (const line of stdout.split(/\r?\n/)) {
      const p = line.trim()
      if (!p.endsWith('.app')) continue
      try {
        fs.accessSync(p, fs.constants.R_OK)
      } catch {
        continue
      }
      names.push(path.basename(p, '.app'))
    }
    return names
  } catch {
    return []
  }
}

async function listWinInstalledFolderNames(): Promise<string[]> {
  const ps = [
    '$dirs = @($env:ProgramFiles, ${env:ProgramFiles(x86)}) | Where-Object { $_ -and (Test-Path $_) }',
    'Get-ChildItem -Path $dirs -Directory -ErrorAction SilentlyContinue | ForEach-Object { $_.Name }'
  ].join('; ')
  try {
    const { stdout } = await execFileAsync(
      'powershell',
      ['-NoProfile', '-NonInteractive', '-Command', ps],
      { windowsHide: true, maxBuffer: 8 * 1024 * 1024 }
    )
    return stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
  } catch {
    return []
  }
}

async function listRunningApplications(): Promise<{ apps: string[]; error?: string }> {
  const collected: string[] = []
  const errors: string[] = []

  if (process.platform === 'darwin') {
    collected.push(...(await listMacAppsViaMdfind()))
    collected.push(...listAppBundlesInDir('/Applications'))
    collected.push(...listAppBundlesInDir('/System/Applications'))
    collected.push(...listAppBundlesInDir(path.join(os.homedir(), 'Applications')))

    const script = [
      'tell application "System Events"',
      '  set procNames to name of every process whose background only is false',
      "  set oldDelims to AppleScript's text item delimiters",
      "  set AppleScript's text item delimiters to return",
      '  set output to procNames as string',
      "  set AppleScript's text item delimiters to oldDelims",
      '  return output',
      'end tell'
    ].join('\n')
    try {
      const { stdout } = await execFileAsync('osascript', ['-e', script])
      const lines = stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
      collected.push(...lines)
    } catch (e) {
      errors.push(
        e instanceof Error
          ? e.message
          : 'Could not list running apps via Accessibility (optional if Spotlight list works).'
      )
    }

    const apps = mergeAppNameCandidates(collected)
    return { apps, error: apps.length === 0 ? errors[0] : undefined }
  }

  if (process.platform === 'win32') {
    const psRun =
      '$p = Get-Process | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | ForEach-Object { $_.ProcessName } | Sort-Object -Unique; [string]::Join([char]10, $p)'
    try {
      const { stdout } = await execFileAsync(
        'powershell',
        ['-NoProfile', '-NonInteractive', '-Command', psRun],
        { windowsHide: true }
      )
      collected.push(
        ...stdout
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
      )
    } catch (e) {
      errors.push(e instanceof Error ? e.message : 'Could not list running programs.')
    }
    collected.push(...(await listWinInstalledFolderNames()))
    const apps = mergeAppNameCandidates(collected)
    return {
      apps,
      error: apps.length === 0 && errors.length ? errors[0] : undefined
    }
  }

  return { apps: [], error: 'App listing is only supported on macOS and Windows.' }
}

async function getForegroundAppName(): Promise<string> {
  if (process.platform === 'darwin') {
    try {
      const { stdout } = await execFileAsync('osascript', [
        '-e',
        'tell application "System Events" to get name of first application process whose frontmost is true'
      ])
      return stdout.trim()
    } catch {
      return ''
    }
  }
  if (process.platform === 'win32') {
    const ps = [
      'Add-Type @"',
      'using System;',
      'using System.Runtime.InteropServices;',
      'public class W {',
      '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
      '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);',
      '}',
      '"@',
      '$h = [W]::GetForegroundWindow()',
      '$p = 0',
      '[void][W]::GetWindowThreadProcessId($h, [ref]$p)',
      'if ($p -eq 0) { "" } else { (Get-Process -Id $p -ErrorAction SilentlyContinue).ProcessName }'
    ].join('\n')
    try {
      const { stdout } = await execFileAsync(
        'powershell',
        ['-NoProfile', '-NonInteractive', '-Command', ps],
        { windowsHide: true }
      )
      return stdout.trim()
    } catch {
      return ''
    }
  }
  return ''
}

async function minimizeFrontmostWindow(): Promise<{ ok: boolean; error?: string }> {
  const fg = await getForegroundAppName()
  if (!fg || isOurProcess(fg)) return { ok: true }

  if (process.platform === 'darwin') {
    const script = [
      'tell application "System Events"',
      '  set frontProc to first application process whose frontmost is true',
      '  try',
      '    tell frontProc',
      '      set value of attribute "AXMinimized" of window 1 to true',
      '    end tell',
      '    return "ok"',
      '  on error err',
      '    return "err:" & err',
      '  end try',
      'end tell'
    ].join('\n')
    try {
      const { stdout } = await execFileAsync('osascript', ['-e', script])
      const out = stdout.trim()
      if (out.startsWith('err:')) return { ok: false, error: out }
      return { ok: true }
    } catch (e) {
      return { ok: false, error: String(e) }
    }
  }
  if (process.platform === 'win32') {
    const ps = [
      'Add-Type @"',
      'using System;',
      'using System.Runtime.InteropServices;',
      'public class Win32 {',
      '  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);',
      '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
      '}',
      '"@',
      '$h = [Win32]::GetForegroundWindow()',
      'if ($h -eq [IntPtr]::Zero) { "no" } else { [Win32]::ShowWindowAsync($h, 6) | Out-Null; "ok" }'
    ].join('\n')
    try {
      await execFileAsync('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], {
        windowsHide: true
      })
      return { ok: true }
    } catch (e) {
      return { ok: false, error: String(e) }
    }
  }
  return { ok: false, error: 'Unsupported OS' }
}

let onboardingWin: BrowserWindow | null = null
let petWin: BrowserWindow | null = null

function createOnboardingWindow() {
  onboardingWin = new BrowserWindow({
    width: 520,
    height: 720,
    title: 'Study Buddy — Setup',
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  if (VITE_DEV_SERVER_URL) {
    onboardingWin.loadURL(`${VITE_DEV_SERVER_URL}#/onboarding`)
  } else {
    onboardingWin.loadFile(indexHtml, { hash: '/onboarding' })
  }

  onboardingWin.on('closed', () => {
    onboardingWin = null
  })
}

function createPetWindow() {
  if (petWin && !petWin.isDestroyed()) return

  const wa0 = screen.getPrimaryDisplay().workArea
  const edge = 12
  const petW = 340
  const petH = 460

  petWin = new BrowserWindow({
    width: petW,
    height: petH,
    x: wa0.x + edge,
    y: Math.round(wa0.y + wa0.height - petH - edge),
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  if (process.platform === 'darwin') {
    petWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  }

  if (VITE_DEV_SERVER_URL) {
    petWin.loadURL(`${VITE_DEV_SERVER_URL}#/pet`)
  } else {
    petWin.loadFile(indexHtml, { hash: '/pet' })
  }

  petWin.on('closed', () => {
    petWin = null
  })
}

function closePetWindow() {
  petWin?.close()
  petWin = null
}

function getPetWorkAreaPayload(): {
  workArea: { x: number; y: number; width: number; height: number }
  windowWidth: number
  windowHeight: number
  windowX: number
  windowY: number
} {
  const fallback = {
    workArea: { x: 0, y: 0, width: 1920, height: 1080 },
    windowWidth: 340,
    windowHeight: 460,
    windowX: 100,
    windowY: 100
  }
  if (!petWin || petWin.isDestroyed()) return fallback
  const b = petWin.getBounds()
  const disp = screen.getDisplayMatching(b)
  const wa = disp.workArea
  return {
    workArea: { x: wa.x, y: wa.y, width: wa.width, height: wa.height },
    windowWidth: b.width,
    windowHeight: b.height,
    windowX: b.x,
    windowY: b.y
  }
}

function clampPetPosition(tx: number, ty: number): [number, number] {
  if (!petWin || petWin.isDestroyed()) return [Math.round(tx), Math.round(ty)]
  const b = petWin.getBounds()
  const disp = screen.getDisplayMatching({ x: tx, y: ty, width: b.width, height: b.height })
  const wa = disp.workArea
  const margin = 12
  const maxX = wa.x + wa.width - b.width - margin
  const maxY = wa.y + wa.height - b.height - margin
  const nx = Math.min(maxX, Math.max(wa.x + margin, Math.round(tx)))
  const ny = Math.min(maxY, Math.max(wa.y + margin, Math.round(ty)))
  return [nx, ny]
}

let petMoveToken = 0

let enforcementTimer: ReturnType<typeof setInterval> | null = null

function startEnforcementLoop() {
  if (enforcementTimer) clearInterval(enforcementTimer)
  enforcementTimer = setInterval(async () => {
    if (!settings.studySessionActive || !settings.windowControlConsent) return
    const name = await getForegroundAppName()
    if (!name) return
    if (isAllowedForeground(name)) return
    petWin?.webContents.send('enforcement:distracted', { appName: name })
    await minimizeFrontmostWindow()
  }, 1800)
}

function stopEnforcementLoop() {
  if (enforcementTimer) {
    clearInterval(enforcementTimer)
    enforcementTimer = null
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
  process.exit(0)
}

if (os.release().startsWith('6.1')) app.disableHardwareAcceleration()
if (process.platform === 'win32') app.setAppUserModelId('com.watchbud.studybuddy')

app.whenReady().then(() => {
  settings = loadSettings()

  ipcMain.handle('settings:get', () => loadSettings())
  ipcMain.handle('settings:save', (_, next: Partial<StudySettings>) => {
    settings = { ...settings, ...next, allowedSites: [] }
    saveSettings(settings)
    return settings
  })
  ipcMain.handle('foreground:get', async () => ({ name: await getForegroundAppName() }))
  ipcMain.handle('apps:list-running', async () => listRunningApplications())
  ipcMain.handle('pet:get-work-area', () => getPetWorkAreaPayload())
  ipcMain.handle('pet:set-mouse-passthrough', (_, passthrough: boolean) => {
    if (!petWin || petWin.isDestroyed()) return
    if (passthrough) petWin.setIgnoreMouseEvents(true, { forward: true })
    else petWin.setIgnoreMouseEvents(false)
  })
  ipcMain.handle('pet:cancel-move', () => {
    petMoveToken++
  })
  ipcMain.handle('pet:animate-to', async (_, tx: number, ty: number, rush?: boolean) => {
    if (!petWin || petWin.isDestroyed()) return
    const token = ++petMoveToken
    const [targetX, targetY] = clampPetPosition(tx, ty)
    const start = petWin.getPosition()
    const dx = targetX - start[0]
    const dy = targetY - start[1]
    const dist = Math.hypot(dx, dy)
    if (dist < 1.5) return

    const pixelStep = rush ? 12 : 2
    const steps = Math.max(1, Math.ceil(dist / pixelStep))

    let gait: 'walk' | 'run'
    let durationMs: number
    let stepDelay: number

    if (rush) {
      gait = 'run'
      durationMs = Math.min(650, Math.max(160, dist * 1.35))
      stepDelay = Math.min(16, Math.max(3, Math.floor(durationMs / steps)))
    } else {
      gait = dist > 280 ? 'run' : 'walk'
      const minMs = gait === 'run' ? 14000 : 18000
      const maxMs = gait === 'run' ? 52000 : 72000
      durationMs = Math.min(maxMs, Math.max(minMs, dist * (gait === 'run' ? 62 : 88)))
      stepDelay = Math.min(220, Math.max(100, Math.floor(durationMs / steps)))
    }

    let announcedStart = false
    try {
      petWin.webContents.send('pet:locomotion-start', { gait, towardRight: dx > 0 })
      announcedStart = true

      for (let i = 1; i <= steps; i++) {
        if (token !== petMoveToken || !petWin || petWin.isDestroyed()) break
        const t = i / steps
        const x = Math.round(start[0] + dx * t)
        const y = Math.round(start[1] + dy * t)
        petWin.setPosition(x, y)
        petWin.webContents.send('pet:stride', {
          phase: (i - 1) % 4,
          towardRight: dx > 0
        })
        await new Promise((r) => setTimeout(r, stepDelay))
      }

      if (token === petMoveToken && petWin && !petWin.isDestroyed()) {
        petWin.setPosition(targetX, targetY)
      }
    } finally {
      if (announcedStart && petWin && !petWin.isDestroyed()) {
        petWin.webContents.send('pet:locomotion-end')
      }
    }
  })
  ipcMain.handle('window:minimize-frontmost', async () => minimizeFrontmostWindow())
  ipcMain.handle('shell:open-accessibility', async () => {
    if (process.platform === 'darwin') {
      await shell.openExternal(
        'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility'
      )
    } else if (process.platform === 'win32') {
      await shell.openExternal('ms-settings:privacy-accessibility')
    }
  })
  ipcMain.handle('study:start', () => {
    settings.studySessionActive = true
    saveSettings(settings)
    createPetWindow()
    onboardingWin?.close()
    startEnforcementLoop()
    return settings
  })
  ipcMain.handle('study:stop', () => {
    settings.studySessionActive = false
    saveSettings(settings)
    stopEnforcementLoop()
    closePetWindow()
    return settings
  })
  ipcMain.handle('pet:ready', () => {
    /* renderer handshake if needed */
  })

  if (settings.setupComplete && settings.studySessionActive) {
    createPetWindow()
    startEnforcementLoop()
  } else {
    createOnboardingWindow()
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    if (settings.setupComplete && settings.studySessionActive) createPetWindow()
    else createOnboardingWindow()
  }
})
