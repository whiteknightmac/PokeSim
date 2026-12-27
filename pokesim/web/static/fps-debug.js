// Opt-in live performance diagnostics. Enable with ?debug-fps=1 on the Live page.
(() => {
  if (new URLSearchParams(window.location.search).get('debug-fps') !== '1') return

  const WINDOW_MS = 2000
  const samples = {raf: [], screen: [], mask: [], longTasks: []}
  const now = () => performance.now()
  const prune = (items, time) => {
    while (items.length && items[0].time < time - WINDOW_MS) items.shift()
  }
  const rate = items => items.length / (WINDOW_MS / 1000)
  const average = items => items.length
    ? items.reduce((sum, item) => sum + item.value, 0) / items.length
    : 0

  const panel = document.createElement('aside')
  panel.setAttribute('aria-live', 'off')
  panel.setAttribute('aria-label', 'Performance diagnostics')
  panel.style.cssText = [
    'position:fixed', 'z-index:99999', 'top:12px', 'right:12px',
    'min-width:190px', 'padding:10px 12px', 'border:1px solid #71806b',
    'border-radius:8px', 'background:rgba(18,24,19,.94)', 'color:#edf2e9',
    'font:12px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace',
    'box-shadow:0 4px 18px rgba(0,0,0,.28)', 'pointer-events:none'
  ].join(';')
  panel.innerHTML = '<strong style="display:block;margin-bottom:4px;color:#c5e6a9">POKESIM · LIVE DIAGNOSTICS</strong>' +
    '<div>Browser refresh <b data-metric="raf">—</b> FPS</div>' +
    '<div>Screen updates <b data-metric="screen">—</b> FPS</div>' +
    '<div>DMG mask avg <b data-metric="mask">—</b> ms</div>' +
    '<div>Long tasks <b data-metric="tasks">—</b> / 2s</div>' +
    '<div style="margin-top:5px;color:#aab5a5;font-size:10px">Rolling 2-second window · ?debug-fps=1</div>'
  document.body.append(panel)

  const screen = document.getElementById('stream')
  screen?.addEventListener('load', () => samples.screen.push({time: now()}))

  const mask = window.PokeSimDmgMask
  if (mask && typeof mask.render === 'function') {
    const render = mask.render
    mask.render = function (...args) {
      const started = now()
      try {
        return render.apply(this, args)
      } finally {
        samples.mask.push({time: now(), value: now() - started})
      }
    }
  }

  if (typeof PerformanceObserver === 'function') {
    try {
      const observer = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          samples.longTasks.push({time: now(), value: entry.duration})
        }
      })
      observer.observe({type: 'longtask', buffered: false})
    } catch (error) {
      // Long-task entries are not supported in every browser.
    }
  }

  let lastPaint = 0
  function measureFrame(time) {
    if (lastPaint && time - lastPaint < 1000) samples.raf.push({time})
    lastPaint = time
    requestAnimationFrame(measureFrame)
  }
  requestAnimationFrame(measureFrame)

  setInterval(() => {
    const time = now()
    for (const values of Object.values(samples)) prune(values, time)
    const set = (name, value) => {
      const target = panel.querySelector('[data-metric="' + name + '"]')
      if (target) target.textContent = value
    }
    set('raf', rate(samples.raf).toFixed(1))
    set('screen', rate(samples.screen).toFixed(1))
    set('mask', average(samples.mask).toFixed(2))
    set('tasks', String(samples.longTasks.length))
  }, 500)
})()
