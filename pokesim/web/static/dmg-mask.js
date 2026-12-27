// Shared DMG framebuffer mask for live screens and Library adventure cards.
(function (root) {
  const WIDTH = 160
  const HEIGHT = 144
  const CELLS = WIDTH * HEIGHT

  function render(picture, context) {
    if (!context || !picture?.complete || !picture.naturalWidth || !picture.naturalHeight) return false
    try {
      context.clearRect(0, 0, WIDTH, HEIGHT)
      context.drawImage(picture, 0, 0, WIDTH, HEIGHT)
      const {data} = context.getImageData(0, 0, WIDTH, HEIGHT)
      const luminance = new Uint8Array(CELLS)
      for (let i = 0, p = 0; i < CELLS; i++, p += 4) {
        luminance[i] = Math.round(data[p] * .2126 + data[p + 1] * .7152 + data[p + 2] * .0722)
      }

      // The old two fractional fillRects covered 42% of each cell edge. Composite their
      // alpha into one pixel so the browser uploads one finished mask instead of drawing
      // two shapes and changing fillStyle for every active cell.
      const output = context.createImageData(WIDTH, HEIGHT)
      const pixels = output.data
      for (let y = 0; y < HEIGHT; y++) {
        for (let x = 0; x < WIDTH; x++) {
          const i = y * WIDTH + x
          const here = luminance[i]
          const left = x ? luminance[i - 1] : here
          const right = x < WIDTH - 1 ? luminance[i + 1] : here
          const above = y ? luminance[i - WIDTH] : here
          const below = y < HEIGHT - 1 ? luminance[i + WIDTH] : here
          const edge = Math.max(Math.abs(here - left), Math.abs(here - right),
            Math.abs(here - above), Math.abs(here - below))
          const tone = Math.max(0, (235 - here) / 220 * .22)
          const strength = Math.max(0, Math.min(.34, Math.max((edge - 7) / 95, tone)))
          if (strength < .012) continue
          const alpha = 1 - (1 - .42 * Number(strength.toFixed(3))) ** 2
          const p = i * 4
          pixels[p] = 25
          pixels[p + 1] = 42
          pixels[p + 2] = 22
          pixels[p + 3] = Math.round(alpha * 255)
        }
      }
      context.putImageData(output, 0, 0)
      return true
    } catch (error) {
      return false
    }
  }

  const exported = {render}
  if (typeof module !== 'undefined' && module.exports) module.exports = exported
  root.PokeSimDmgMask = exported
})(typeof globalThis !== 'undefined' ? globalThis : this)
