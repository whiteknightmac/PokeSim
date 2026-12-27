/*
 * GBC pixel-transparency pass for PokeSim.
 *
 * Adapted independently for PokeSim's 160x144 browser-rendered frames from
 * the visual technique in Pixel Transparency by Matt Akins:
 * https://github.com/mattakins/Pixel_Transparency
 *
 * The original Pixel Transparency project is MIT-licensed. See
 * docs/third_party_licenses/Pixel_Transparency_MIT.txt.
 *
 * Bright LCD pixels blend into a softly textured Pocket-coloured backing.
 * A subtle offset shadow gives dark artwork a little physical separation.
 * This is a presentation-only pass: emulator frames and saves are untouched.
 */
(() => {
  const WIDTH = 160
  const HEIGHT = 144
  const BASE = [166, 172, 132] // Pixel Transparency's classic Pocket tint (#A6AC84).
  const BASE_ALPHA = 0.20
  const BRIGHTNESS_SCALE = 2.665
  const SHADOW_OPACITY = 0.5
  const SHADOW_DARKEN = 0.8

  function hash(x, y, octave) {
    let value = Math.imul(x + octave * 1013, 0x45d9f3b)
    value ^= Math.imul(y + octave * 7919, 0x119de1f3)
    value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
    value ^= value >>> 16
    return (value >>> 0) / 4294967295
  }

  function paperGrain(x, y) {
    const first = hash(x, y, 0) * 0.5
    const second = hash(x * 2, y * 2, 1) * 0.25
    const third = hash(x * 4, y * 4, 2) * 0.125
    return ((first + second + third) - 0.4375) * 0.065 * 255
  }

  function isGbcCard(card) {
    if (!card || card.classList.contains('lcd-dmg-monochrome')) return false
    return card.classList.contains('lcd-gbc') ||
      card.classList.contains('lcd-pikachu-edition') ||
      card.classList.contains('handheld-pikachu') ||
      Array.from(card.classList).some(name => name.startsWith('handheld-gbc--'))
  }

  function removePass(card, wrapper) {
    card?.classList.remove('gbc-transparency-active')
    wrapper?.querySelector(':scope > canvas.gbc-pixel-transparency')?.remove()
  }

  function apply(image) {
    const card = image?.closest('.game-card, .adventure-card')
    const wrapper = image?.closest('.lcd-image')
    if (!card || !wrapper) return false

    if (!isGbcCard(card)) {
      removePass(card, wrapper)
      return false
    }
    if (!image.complete || !image.naturalWidth || !image.naturalHeight) return false

    let canvas = wrapper.querySelector(':scope > canvas.gbc-pixel-transparency')
    if (!canvas) {
      canvas = document.createElement('canvas')
      canvas.className = 'gbc-pixel-transparency'
      canvas.width = WIDTH
      canvas.height = HEIGHT
      canvas.setAttribute('aria-hidden', 'true')
      wrapper.append(canvas)
    }

    const context = canvas.getContext('2d', {willReadFrequently: true})
    if (!context) {
      removePass(card, wrapper)
      return false
    }

    const sourceKey = image.currentSrc || image.src
    if (canvas.dataset.source === sourceKey) {
      card.classList.add('gbc-transparency-active')
      return true
    }

    try {
      context.clearRect(0, 0, WIDTH, HEIGHT)
      context.drawImage(image, 0, 0, WIDTH, HEIGHT)
      const frame = context.getImageData(0, 0, WIDTH, HEIGHT)
      const source = new Uint8ClampedArray(frame.data)
      const output = frame.data
      const brightnessMap = new Float32Array(WIDTH * HEIGHT)
      const whiteMap = new Uint8Array(WIDTH * HEIGHT)

      // Cache source luminance and white-pixel detection once per frame. The
      // shadow pass samples this small map instead of rereading RGB channels.
      for (let i = 0, pixel = 0; i < brightnessMap.length; i++, pixel += 4) {
        const red = source[pixel]
        const green = source[pixel + 1]
        const blue = source[pixel + 2]
        const brightness = (red * 0.2126 + green * 0.7152 + blue * 0.0722) / 255
        brightnessMap[i] = brightness
        whiteMap[i] = brightness > 0.90 && Math.min(red, green, blue) / 255 > 0.81 ? 1 : 0
      }

      for (let y = 0; y < HEIGHT; y++) {
        for (let x = 0; x < WIDTH; x++) {
          const index = y * WIDTH + x
          const pixel = index * 4
          const brightness = brightnessMap[index]

          // Recreate the shader's soft, offset 3x3 drop shadow on the backing.
          let shadow = 0
          let samples = 0
          for (let sy = -1; sy <= 1; sy++) {
            for (let sx = -1; sx <= 1; sx++) {
              const sampleX = x - 3 + sx
              const sampleY = y - 3 + sy
              if (sampleX < 0 || sampleX >= WIDTH || sampleY < 0 || sampleY >= HEIGHT) continue
              const sample = sampleY * WIDTH + sampleX
              if (whiteMap[sample]) continue
              shadow += 1 - brightnessMap[sample]
              samples++
            }
          }
          const shadowStrength = samples ? (shadow / samples) * SHADOW_OPACITY : 0
          const grain = paperGrain(x, y)
          const shade = 1 - shadowStrength * SHADOW_DARKEN
          const backingRed = Math.max(0, Math.min(255, BASE[0] + grain)) * shade
          const backingGreen = Math.max(0, Math.min(255, BASE[1] + grain)) * shade
          const backingBlue = Math.max(0, Math.min(255, BASE[2] + grain)) * shade

          // Pixel Transparency v1.1's default bright-pixel mode:
          // 0.20 base alpha × perceptual brightness × 2.665.
          const transparency = Math.max(0, Math.min(1,
            BASE_ALPHA * brightness * BRIGHTNESS_SCALE))

          output[pixel] = source[pixel] * (1 - transparency) + backingRed * transparency
          output[pixel + 1] = source[pixel + 1] * (1 - transparency) + backingGreen * transparency
          output[pixel + 2] = source[pixel + 2] * (1 - transparency) + backingBlue * transparency
          output[pixel + 3] = source[pixel + 3]
        }
      }

      context.putImageData(frame, 0, 0)
      canvas.dataset.source = sourceKey
      card.classList.add('gbc-transparency-active')
      return true
    } catch (error) {
      // If the browser cannot read the frame, keep the established CSS treatment.
      removePass(card, wrapper)
      return false
    }
  }

  window.PokeSimGbcTransparency = {apply}
})()
