(() => {
  const screen = document.getElementById('stream')
  if (!screen) return

  const status = document.createElement('span')
  status.className = 'screen-status'
  status.setAttribute('role', 'status')
  status.textContent = 'Connecting to game screen…'
  screen.parentElement.append(status)

  // One LCD cell maps to one native Game Boy pixel (160x144). Measure the
  // rendered image, not the fullscreen viewport, so letterboxing and aspect
  // ratio constraints cannot stretch the grid out of registration.
  const lcdImage = screen.parentElement

  // DMG-only content-aware pixel mask. The stream is already decoded into an
  // image, so analyse a tiny 160x144 copy rather than touching emulator state.
  // Flat regions get almost no grid; strong local contrast brings the cell
  // boundaries back around artwork, text and sprites.
  const liveCard = screen.closest('.game-card')
  let maskCanvas
  let maskContext
  let maskSource
  if (liveCard && typeof document.createElement('canvas').getContext === 'function') {
    maskCanvas = document.createElement('canvas')
    maskCanvas.width = 160
    maskCanvas.height = 144
    maskCanvas.setAttribute('aria-hidden', 'true')
    maskCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:2;pointer-events:none;image-rendering:pixelated;mix-blend-mode:soft-light'
    lcdImage.append(maskCanvas)
    maskContext = maskCanvas.getContext('2d', {willReadFrequently: true})
    if (!maskContext) maskCanvas.remove()
  }

  function updateDmgPixelMask() {
    if (!maskContext || !liveCard?.classList.contains('lcd-mask-active') ||
        !screen.complete || !screen.naturalWidth || !screen.naturalHeight) return
    // Avoid reprocessing the same decoded frame and keep the work bounded.
    if (maskSource === screen.src) return
    maskSource = screen.src
    if (!window.PokeSimDmgMask?.render(screen, maskContext)) {
      // Tainted/unsupported canvas: leave the original CSS texture in place.
      lcdImage.classList.remove('lcd-mask-active')
      maskCanvas.remove()
      maskContext = null
    }
  }
  screen.addEventListener('load', updateDmgPixelMask)
  // The cartridge/palette class is applied later by app.js after its first
  // state request, so watch the existing card rather than guessing at startup.
  if (liveCard && maskContext && typeof MutationObserver === 'function') {
    const syncMaskClass = () => {
      const enabled = liveCard.classList.contains('lcd-dmg') ||
        liveCard.classList.contains('lcd-dmg-monochrome')
      liveCard.classList.toggle('lcd-mask-active', enabled)
      if (enabled) updateDmgPixelMask()
    }
    const maskClassObserver = new MutationObserver(syncMaskClass)
    maskClassObserver.observe(liveCard, {attributes: true, attributeFilter: ['class']})
    syncMaskClass()
  }
  function updateLcdPixelGrid() {
    if (!screen.naturalWidth || !screen.naturalHeight) return
    const bounds = screen.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return
    lcdImage.style.setProperty('--lcd-pixel-x', `${bounds.width / screen.naturalWidth}px`)
    lcdImage.style.setProperty('--lcd-pixel-y', `${bounds.height / screen.naturalHeight}px`)
  }
  const lcdResizeObserver = typeof ResizeObserver === 'function'
    ? new ResizeObserver(updateLcdPixelGrid)
    : null
  lcdResizeObserver?.observe(screen)
  lcdResizeObserver?.observe(lcdImage)
  screen.addEventListener('load', updateLcdPixelGrid)
  document.addEventListener('fullscreenchange', () => requestAnimationFrame(updateLcdPixelGrid))
  window.addEventListener('resize', updateLcdPixelGrid)

  const frameInterval = 100
  // A stream that shows no frame this soon is being held back on the way, usually by a proxy
  // that buffers it. The page then polls for frames instead.
  const streamGrace = 2000
  const debugFrameStream = new URLSearchParams(window.location.search).get('debug-fps') === '1'
  const parts = window.PokeSimFrameStream
  const canStream = Boolean(parts && typeof ReadableStream === 'function' && typeof Blob === 'function' &&
    typeof AbortController === 'function' && typeof PokeSim?.fetch === 'function')
  // One open stream sends every frame the game draws. Polling is the fallback.
  let streaming = canStream
  let pollFailed = false
  let timer
  let controller
  let busy = false
  let pageActive = true
  let displayedUrl
  // Cached sound plays behind the live edge. Frames wait the same time so picture and sound match.
  const queue = window.PokeSimFrameDelay?.createFrameQueue()
  let showTimer
  const delay = () => (queue && window.PokeSimAudioSync?.delay()) || 0

  function show(url) {
    const previousUrl = displayedUrl
    screen.src = url
    displayedUrl = url
    if (previousUrl) URL.revokeObjectURL(previousUrl)
  }

  function showDue() {
    clearTimeout(showTimer)
    const {show: frame, drop} = queue.take(performance.now())
    for (const url of drop) URL.revokeObjectURL(url)
    if (frame) show(frame)
    const next = queue.next()
    if (next !== null) showTimer = setTimeout(showDue, Math.max(0, next - performance.now()))
  }

  function dropQueued() {
    if (!queue?.size) return
    clearTimeout(showTimer)
    for (const url of queue.clear()) URL.revokeObjectURL(url)
  }

  // Decode a frame before it replaces the picture, then show it now or when cached sound reaches
  // it. Returns whether the frame was kept. A frame that cannot be decoded throws.
  const frameMetrics = window.PokeSimFrameMetrics
  const streamDiagnostics = frameMetrics?.streamDiagnostics || null
  const streamSupport = [
    ['ReadableStream', typeof ReadableStream === 'function'],
    ['Blob', typeof Blob === 'function'],
    ['AbortController', typeof AbortController === 'function'],
    ['Fetch', typeof PokeSim?.fetch === 'function'],
  ]
  if (streamDiagnostics) {
    streamDiagnostics.support = streamSupport.map(([name, supported]) => `${name} ${supported ? 'yes' : 'no'}`).join(' · ')
    if (!canStream) streamDiagnostics.result = 'Streaming unavailable'
  }

  async function present(blob, signal) {
    const url = URL.createObjectURL(blob)
    try {
      const candidate = new Image()
      candidate.src = url
      await candidate.decode()
      frameMetrics?.decoded.push({time: performance.now()})
    } catch (error) {
      URL.revokeObjectURL(url)
      throw error
    }
    if (signal.aborted || !pageActive || document.hidden) {
      URL.revokeObjectURL(url)
      return false
    }
    const wait = delay()
    if (wait > 0) {
      for (const old of queue.push(url, performance.now() + wait * 1000)) URL.revokeObjectURL(old)
      showDue()
    } else {
      dropQueued()
      show(url)
    }
    status.hidden = true
    return true
  }

  async function nextFrame() {
    if (busy || !pageActive || document.hidden) return
    busy = true
    if (frameMetrics) frameMetrics.mode = 'poll'
    const started = performance.now()
    controller = new AbortController()
    const request = controller
    const timeout = setTimeout(() => request.abort(), 5000)
    let retryDelay = frameInterval
    try {
      const response = await PokeSim.fetch('/frame.jpg', {cache: 'no-store', signal: request.signal})
      if (!response.ok) throw new Error('Frame unavailable')
      const blob = await response.blob()
      frameMetrics?.received.push({time: performance.now(), sequence: null})
      if (await present(blob, request.signal) && pollFailed) {
        // Back after an outage, so the stream is worth another try.
        pollFailed = false
        streaming = canStream
      }
    } catch (error) {
      if (!request.signal.aborted || (pageActive && !document.hidden)) {
        status.textContent = 'Reconnecting to game screen…'
        status.hidden = false
        retryDelay = 1000
        pollFailed = true
      }
    } finally {
      clearTimeout(timeout)
      controller = undefined
      busy = false
      if (pageActive && !document.hidden) {
        timer = setTimeout(connect, Math.max(0, retryDelay - (performance.now() - started)))
      }
    }
  }

  async function openStream() {
    if (busy || !pageActive || document.hidden) return
    busy = true
    controller = new AbortController()
    const request = controller
    let shown = 0
    let held = false
    const started = performance.now()
    if (streamDiagnostics) {
      streamDiagnostics.result = 'Opening stream'
      streamDiagnostics.contentType = ''
      streamDiagnostics.firstByteMs = null
      streamDiagnostics.firstFrameMs = null
      streamDiagnostics.fallback = ''
      streamDiagnostics.error = ''
    }
    const grace = setTimeout(() => {
      held = true
      if (streamDiagnostics) streamDiagnostics.fallback = `No complete frame within ${streamGrace}ms`
      request.abort()
    }, streamGrace)
    try {
      const response = await PokeSim.fetch(debugFrameStream ? '/stream?debug-fps=1' : '/stream', {cache: 'no-store', signal: request.signal})
      if (response.ok && frameMetrics) frameMetrics.mode = 'stream'
      const contentType = response.headers?.get('content-type') || ''
      if (streamDiagnostics) {
        streamDiagnostics.contentType = contentType || 'Missing Content-Type'
        streamDiagnostics.result = `HTTP ${response.status ?? (response.ok ? 200 : 'error')}`
      }
      const boundary = parts.boundaryOf(contentType)
      const reader = response.ok && boundary ? response.body?.getReader() : null
      if (!response.ok) throw new Error(`Stream request returned HTTP ${response.status ?? 'unknown'}`)
      if (!boundary) throw new Error('Response is missing the multipart boundary')
      if (!reader) throw new Error('Response has no readable stream body')
      const split = parts.createPartReader(boundary)
      while (true) {
        const {done, value} = await reader.read()
        if (done) break
        if (streamDiagnostics && streamDiagnostics.firstByteMs === null) {
          streamDiagnostics.firstByteMs = Math.round(performance.now() - started)
        }
        const frames = split.push(value)
        if (frames.length && streamDiagnostics && streamDiagnostics.firstFrameMs === null) {
          streamDiagnostics.firstFrameMs = Math.round(performance.now() - started)
          streamDiagnostics.result = `First frame at ${streamDiagnostics.firstFrameMs}ms`
        }
        for (const frame of frames) {
          const sequence = Number(frame.headers?.['x-pokesim-frame-seq']) || null
          const brokerTime = Number(frame.headers?.['x-pokesim-broker-time']) || null
          frameMetrics?.received.push({time: performance.now(), sequence})
          if (sequence !== null && frameMetrics) frameMetrics.lastSequence = sequence
          if (brokerTime !== null && frameMetrics) {
            if (frameMetrics.lastBrokerTime !== null && brokerTime > frameMetrics.lastBrokerTime) {
              frameMetrics.broker.push({time: performance.now(), value: 1 / (brokerTime - frameMetrics.lastBrokerTime)})
            }
            frameMetrics.lastBrokerTime = brokerTime
            frameMetrics.brokerSequence = Number(frame.headers?.['x-pokesim-broker-seq']) || null
          }
        }
        // Frames shown at once only need the newest. Frames held for cached sound all keep their turn.
        for (const frame of delay() > 0 ? frames : frames.slice(-1)) {
          try {
            if (!await present(new Blob([frame.body], {type: frame.type || 'image/png'}), request.signal)) continue
          } catch (error) {
            continue
          }
          shown += 1
          clearTimeout(grace)
        }
      }
    } catch (error) {
      if (streamDiagnostics && !request.signal.aborted) {
        streamDiagnostics.error = String(error?.message || error).slice(0, 100)
        streamDiagnostics.result = 'Stream failed'
      }
    } finally {
      clearTimeout(grace)
      controller = undefined
      busy = false
    }
    // A hidden tab or a page left behind stops here. Showing it again reconnects.
    if (!pageActive || document.hidden || (request.signal.aborted && !held)) return
    if (!shown) {
      // Nothing came through. Poll as before. A held stream will not do better on a retry.
      if (streamDiagnostics && !streamDiagnostics.fallback && !streamDiagnostics.error) {
        streamDiagnostics.fallback = 'Stream ended before a usable frame arrived'
      }
      streaming = false
      connect()
    } else {
      if (streamDiagnostics) streamDiagnostics.result = `Connected · first frame ${streamDiagnostics.firstFrameMs ?? '?'}ms`
      timer = setTimeout(connect, frameInterval)
    }
  }

  function connect() {
    clearTimeout(timer)
    if (busy) return
    void (streaming ? openStream() : nextFrame())
  }

  function suspend() {
    clearTimeout(timer)
    controller?.abort()
    dropQueued()
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) suspend()
    else connect()
  })
  window.addEventListener('pagehide', () => {
    pageActive = false
    suspend()
  })
  window.addEventListener('pageshow', () => {
    pageActive = true
    connect()
  })
  window.pokesimScreen = {reconnect: connect}
  connect()
})()
