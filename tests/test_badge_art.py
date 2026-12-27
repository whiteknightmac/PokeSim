from __future__ import annotations

from hashlib import sha1
from io import BytesIO

from PIL import Image

from pokesim.badge_art import TILE_BYTES, _extract_cached, _rom_offset


def tile(fill: tuple[int, int]) -> bytes:
    return bytes(fill) * 8


def badge_tiles(seed: int) -> bytes:
    # Four visually distinct 8x8 tiles, one for each quadrant of a badge.
    return (tile((0xFF, 0x00)) + tile((0x00, 0xFF))
            + tile((0xFF, 0xFF)) + tile((0x00, 0x00)))


def test_gen1_badges_are_read_from_interleaved_face_badge_tiles():
    rom = bytearray(0x10000)
    graphics = _rom_offset(3, 0x6A9E)
    for index in range(8):
        start = graphics + (index * 8 + 4) * TILE_BYTES
        rom[start:start + 4 * TILE_BYTES] = badge_tiles(index)
    raw = bytes(rom)

    sprites = _extract_cached(sha1(raw).hexdigest(), "red", raw, None)

    assert len(sprites) == 8
    image = Image.open(BytesIO(sprites[0])).convert("RGBA")
    assert image.size == (16, 16)
    assert image.getpixel((0, 0))[3] == 255
    assert image.getpixel((8, 0))[3] == 255
    assert image.getpixel((0, 8))[3] == 255
    assert image.getpixel((8, 8))[3] == 0


def test_gen2_badges_are_read_from_cartridge_symbol_address():
    rom = bytearray(0x20000)
    graphics = _rom_offset(9, 0x622F)
    for index in range(8):
        start = graphics + index * 4 * TILE_BYTES
        rom[start:start + 4 * TILE_BYTES] = badge_tiles(index)
    raw = bytes(rom)

    sprites = _extract_cached(sha1(raw).hexdigest(), "gold", raw, (9, 0x622F))

    assert len(sprites) == 8
    image = Image.open(BytesIO(sprites[7])).convert("RGBA")
    assert image.size == (16, 16)
    assert image.getpixel((0, 0))[3] == 255
    assert image.getpixel((8, 8))[3] == 0
