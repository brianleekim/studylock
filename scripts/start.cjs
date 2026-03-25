const { spawn } = require('child_process')
const path = require('path')

const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE

const root = path.join(__dirname, '..')
const child = spawn('npx', ['electron', '.'], {
  cwd: root,
  env,
  stdio: 'inherit',
  shell: true
})
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  process.exit(code ?? 1)
})
