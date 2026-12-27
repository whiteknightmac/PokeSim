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
    try {
      maskContext.clearRect(0, 0, 160, 144)
      maskContext.drawImage(screen, 0, 0, 160, 144)
      const {data} = maskContext.getImageData(0, 0, 160, 144)
      const luminance = new Uint8Array(160 * 144)
      for (let i = 0, p = 0; i < luminance.length; i++, p += 4) {
        luminance[i] = Math.round(data[p] * .2126 + data[p + 1] * .7152 + data[p + 2] * .0722)
      }
      maskContext.clearRect(0, 0, 160, 144)
      // A native LCD cell gets a stronger boundary when its neighbourhood
      // contains an edge. Smoothly ramp the line strength to avoid harsh specks.
      for (let y = 0; y < 144; y++) {
        for (let x = 0; x < 160; x++) {
          const i = y * 160 + x
          const here = luminance[i]
          const left = x ? luminance[i - 1] : here
          const right = x < 159 ? luminance[i + 1] : here
          const above = y ? luminance[i - 160] : here
          const below = y < 143 ? luminance[i + 160] : here
          const edge = Math.max(Math.abs(here - left), Math.abs(here - right),
            Math.abs(here - above), Math.abs(here - below))
          // Darker DMG shades also count as active cells, so solid sprite fills
          // retain their lattice even when their interior has no local edge.
          const tone = Math.max(0, (235 - here) / 220 * .22)
          const strength = Math.max(0, Math.min(.34, Math.max((edge - 7) / 95, tone)))
          if (strength < .012) continue
          maskContext.fillStyle = 'rgba(25,42,22,' + strength.toFixed(3) + ')'
          // Fine top/left cell seams; each native pixel remains a square.
          maskContext.fillRect(x, y, 1, .42)
          maskContext.fillRect(x, y, .42, 1)
        }
      }
    } catch (error) {
      // Tainted/unsupported canvas: leave the original CSS texture in place.
      lcdImage.classList.remove('lcd-mask-active')
      maskCanvas.remove()
      maskContext = null
    }
  }
  screen.addEventListener('load', updateDmgPixelMask)

  // Run the GBC backing-material pass on each decoded Live frame. The class
  // observer catches the cartridge/palette selection applied by app.js later.
  const updateGbcTransparency = () => window.PokeSimGbcTransparency?.apply(screen)
  screen.addEventListener('load', updateGbcTransparency)
  if (liveCard && typeof MutationObserver === 'function') {
    const gbcClassObserver = new MutationObserver(updateGbcTransparency)
    gbcClassObserver.observe(liveCard, {attributes: true, attributeFilter: ['class']})
    updateGbcTransparency()
  }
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
  const parts = window.PokeSimFrameStream
  const canStream = Boolean(parts && typeof ReadableStream === 'function' && typeof Blob === 'function')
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
  async function present(blob, signal) {
    const url = URL.createObjectURL(blob)
    try {
      const candidate = new Image()
      candidate.src = url
      await candidate.decode()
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
    const started = performance.now()
    controller = new AbortController()
    const request = controller
    const timeout = setTimeout(() => request.abort(), 5000)
    let retryDelay = frameInterval
    try {
      const response = await PokeSim.fetch('/frame.jpg', {cache: 'no-store', signal: request.signal})
      if (!response.ok) throw new Error('Frame unavailable')
      if (await present(await response.blob(), request.signal) && pollFailed) {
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
    const grace = setTimeout(() => {
      held = true
      request.abort()
    }, streamGrace)
    try {
      const response = await PokeSim.fetch('/stream', {cache: 'no-store', signal: request.signal})
      const boundary = parts.boundaryOf(response.headers?.get('content-type'))
      const reader = response.ok && boundary ? response.body?.getReader() : null
      if (!reader) throw new Error('Stream unavailable')
      const split = parts.createPartReader(boundary)
      while (true) {
        const {done, value} = await reader.read()
        if (done) break
        const frames = split.push(value)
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
      // Polling takes over below, or the stream opens again.
    } finally {
      clearTimeout(grace)
      controller = undefined
      busy = false
    }
    // A hidden tab or a page left behind stops here. Showing it again reconnects.
    if (!pageActive || document.hidden || (request.signal.aborted && !held)) return
    if (!shown) {
      // Nothing came through. Poll as before. A held stream will not do better on a retry.
      streaming = false
      connect()
    } else {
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
