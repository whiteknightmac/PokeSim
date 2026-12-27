const assert = require('node:assert/strict')
const test = require('node:test')

const {render} = require('../pokesim/web/static/dmg-mask.js')

function fixture() {
  const source = new Uint8ClampedArray(160 * 144 * 4)
  for (let i = 0; i < source.length; i += 4) {
    source[i] = 255
    source[i + 1] = 255
    source[i + 2] = 255
    source[i + 3] = 255
  }
  const calls = {clear: 0, draw: 0, read: 0, write: 0}
  let output
  const context = {
    clearRect() { calls.clear += 1 },
    drawImage() { calls.draw += 1 },
    getImageData() { calls.read += 1
      return {data: source} },
    createImageData(width, height) {
      return {data: new Uint8ClampedArray(width * height * 4)}
    },
    putImageData(image) { calls.write += 1
      output = image.data },
  }
  return {
    context,
    calls,
    output: () => output,
    source,
    picture: {complete: true, naturalWidth: 160, naturalHeight: 144},
  }
}

test('batches the DMG mask into one image upload and leaves flat white pixels clear', () => {
  const view = fixture()
  assert.equal(render(view.picture, view.context), true)
  assert.deepEqual(view.calls, {clear: 1, draw: 1, read: 1, write: 1})
  assert.equal(view.output().some((value, index) => index % 4 === 3 && value !== 0), false)
})

test('marks dark pixels and their local edges while leaving distant white pixels clear', () => {
  const view = fixture()
  view.source[0] = 0
  view.source[1] = 0
  view.source[2] = 0
  assert.equal(render(view.picture, view.context), true)
  const alphaAt = (x, y) => view.output()[(y * 160 + x) * 4 + 3]
  assert.ok(alphaAt(0, 0) > 0)
  assert.ok(alphaAt(1, 0) > 0)
  assert.ok(alphaAt(0, 1) > 0)
  assert.equal(alphaAt(20, 20), 0)
})

test('returns false when canvas pixel access is unavailable', () => {
  const view = fixture()
  view.context.getImageData = () => { throw new Error('Canvas unavailable') }
  assert.equal(render(view.picture, view.context), false)
})
