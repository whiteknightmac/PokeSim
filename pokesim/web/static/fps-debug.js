// Opt-in live performance diagnostics. Enable with ?debug-fps=1 on the Live page.
(() => {
  if (new URLSearchParams(window.location.search).get('debug-fps') !== '1') return

  const WINDOW_MS = 2000
  const samples = {raf: [], received: [], decoded: [], displayed: [], worker: [], broker: [], mask: [], longTasks: []}
  const metrics = window.PokeSimFrameMetrics = {received: samples.received, decoded: samples.decoded,
    displayed: samples.displayed, broker: samples.broker, mode: 'connecting', lastSequence: null,
    workerSequence: null, lastBrokerTime: null, brokerSequence: null,
    streamDiagnostics: {support: 'checking', result: 'Not started', contentType: '', firstByteMs: null,
      firstFrameMs: null, fallback: '', error: ''}}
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
    'min-width:225px', 'padding:10px 12px', 'border:1px solid #71806b',
    'border-radius:8px', 'background:rgba(18,24,19,.94)', 'color:#edf2e9',
    'font:12px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace',
    'box-shadow:0 4px 18px rgba(0,0,0,.28)', 'pointer-events:auto',
    'user-select:text', '-webkit-user-select:text', 'cursor:text'
  ].join(';')
  panel.innerHTML = '<strong style="display:block;margin-bottom:4px;color:#c5e6a9">POKESIM · LIVE DIAGNOSTICS</strong>' +
    '<div>Browser refresh <b data-metric="raf">-</b> FPS</div>' +
    '<div>Worker publishes <b data-metric="worker">-</b> FPS</div>' +
    '<div>Broker forwards <b data-metric="broker">-</b> FPS</div>' +
    '<div>Stream received <b data-metric="received">-</b> FPS</div>' +
    '<div>Image decoded <b data-metric="decoded">-</b> FPS</div>' +
    '<div>Screen displayed <b data-metric="displayed">-</b> FPS</div>' +
    '<div>Delivery mode <b data-metric="mode">connecting</b></div>' +
    '<div>Stream APIs <b data-metric="stream-support">checking</b></div>' +
    '<div>Stream result <b data-metric="stream-result">Not started</b></div>' +
    '<div>Stream timing <b data-metric="stream-timing">-</b></div>' +
    '<div>Stream type <b data-metric="stream-type">-</b></div>' +
    '<div>Worker sequence <b data-metric="sequence">-</b></div>' +
    '<div>Worker-to-browser gap <b data-metric="gap">-</b> frames</div>' +
    '<div>Last worker frame <b data-metric="age">-</b> ms ago</div>' +
    '<div>DMG mask avg <b data-metric="mask">-</b> ms</div>' +
    '<div>Emulator tick avg <b data-metric="tick">-</b> ms</div>' +
    '<div>Frame encode avg <b data-metric="encode">-</b> ms</div>' +
    '<div>Snapshot avg <b data-metric="observe">-</b> ms</div>' +
    '<div>Frame pacing avg <b data-metric="pace">-</b> ms</div>' +
    '<div>Long tasks <b data-metric="tasks">-</b> / 2s</div>' +
    '<div style="margin-top:5px;color:#aab5a5;font-size:10px">Rolling 2-second window · ?debug-fps=1</div>'
  document.body.append(panel)

  const screen = document.getElementById('stream')
  screen?.addEventListener('load', () => samples.displayed.push({time: now()}))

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
        for (const entry of list.getEntries()) samples.longTasks.push({time: now(), value: entry.duration})
      })
      observer.observe({type: 'longtask', buffered: false})
    } catch (error) {
      // Long-task entries are not supported in every browser.
    }
  }

  const base = document.querySelector('meta[name="pokesim-base"]')?.content || ''
  let previousWorker = null
  async function sampleWorker() {
    try {
      const response = await fetch(base + '/api/frame-diagnostics', {cache: 'no-store'})
      if (!response.ok) throw new Error('Diagnostics unavailable')
      const data = await response.json()
      const time = now()
      metrics.workerSequence = data.frame_seq
      const age = panel.querySelector('[data-metric="age"]')
      if (age) age.textContent = data.last_publish_age_ms === null ? '-' : String(data.last_publish_age_ms)
      if (previousWorker && time > previousWorker.time) {
        const delta = Math.max(0, data.frame_seq - previousWorker.sequence)
        samples.worker.push({time, value: delta * 1000 / (time - previousWorker.time)})
      }
      previousWorker = {time, sequence: data.frame_seq}
      const target = panel.querySelector('[data-metric="sequence"]')
      if (target) target.textContent = String(data.frame_seq)
      const timing = data.timing_avg_ms || {}
      for (const [name, key] of [['tick', 'emulator_tick'], ['encode', 'frame_encode_publish'],
        ['observe', 'snapshot_observe'], ['pace', 'frame_pacing']]) {
        const metric = panel.querySelector('[data-metric="' + name + '"]')
        if (metric) metric.textContent = Number(timing[key] || 0).toFixed(2)
      }
    } catch (error) {
      previousWorker = null
      const target = panel.querySelector('[data-metric="worker"]')
      if (target) target.textContent = 'n/a'
    }
  }

  let lastPaint = 0
  function measureFrame(time) {
    if (lastPaint && time - lastPaint < 1000) samples.raf.push({time})
    lastPaint = time
    requestAnimationFrame(measureFrame)
  }
  requestAnimationFrame(measureFrame)
  sampleWorker()

  setInterval(() => {
    const time = now()
    for (const values of Object.values(samples)) prune(values, time)
    const set = (name, value) => {
      const target = panel.querySelector('[data-metric="' + name + '"]')
      if (target) target.textContent = value
    }
    const workerRate = samples.worker.length
      ? (samples.worker.reduce((sum, item) => sum + item.value, 0) / samples.worker.length).toFixed(1)
      : '-'
    set('raf', rate(samples.raf).toFixed(1))
    set('worker', workerRate)
    const brokerRate = samples.broker.length
      ? (samples.broker.reduce((sum, item) => sum + item.value, 0) / samples.broker.length).toFixed(1)
      : '-'
    set('broker', brokerRate)
    set('received', rate(samples.received).toFixed(1))
    set('decoded', rate(samples.decoded).toFixed(1))
    set('displayed', rate(samples.displayed).toFixed(1))
    set('mode', metrics.mode)
    const stream = metrics.streamDiagnostics
    set('stream-support', stream.support)
    set('stream-result', stream.fallback || stream.error || stream.result)
    const byteTime = stream.firstByteMs === null ? '-' : `byte ${stream.firstByteMs}ms`
    const frameTime = stream.firstFrameMs === null ? '-' : `frame ${stream.firstFrameMs}ms`
    set('stream-timing', [byteTime, frameTime].filter(value => value !== '-').join(' · ') || '-')
    set('stream-type', stream.contentType || '-')
    set('gap', metrics.lastSequence === null || metrics.workerSequence === null
      ? '-' : String(Math.max(0, metrics.workerSequence - metrics.lastSequence)))
    set('mask', average(samples.mask).toFixed(2))
    set('tasks', String(samples.longTasks.length))
    sampleWorker()
  }, 500)
})()
