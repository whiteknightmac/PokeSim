"""Extract the original trainer-card badge sprites from the active, verified cartridge ROM."""
from __future__ import annotations

from functools import lru_cache
import hashlib
import io
from pathlib import Path

from PIL import Image


# The Gen I addresses are from the matching pret symbol maps. Red and Blue share the
# pokered layout; Yellow has its own graphics bank layout.
GEN1_BADGE_GFX = {
    "red": (0x03, 0x6A9E),
    "blue": (0x03, 0x6A9E),
    "yellow": (0x03, 0x691B),
}
TILE_BYTES = 16
BADGES_PER_REGION = 8

# Each badge is four adjacent 8x8 2bpp tiles. These restrained palettes tint the
# original cartridge pixels; unearned badges are desaturated in the Live UI.
BADGE_COLOURS = (
    (104, 111, 117), (73, 139, 190), (210, 177, 62), (90, 151, 102),
    (190, 105, 145), (132, 111, 177), (202, 119, 62), (174, 145, 78),
)


def _rom_offset(bank: int, address: int) -> int:
    if not 0x4000 <= address < 0x8000:
        raise ValueError("Badge graphics symbol is not in a switchable ROM bank")
    return bank * 0x4000 + address - 0x4000


def _tile_pixels(raw: bytes) -> list[list[int]]:
    pixels = [[0] * 8 for _ in range(8)]
    for y in range(8):
        low, high = raw[y * 2:y * 2 + 2]
        for x in range(8):
            bit = 7 - x
            pixels[y][x] = ((low >> bit) & 1) | (((high >> bit) & 1) << 1)
    return pixels


def _badge_png(tile_data: bytes, colour: tuple[int, int, int]) -> bytes:
    if len(tile_data) != TILE_BYTES * 4:
        raise ValueError("A badge must contain exactly four 2bpp tiles")
    tiles = [_tile_pixels(tile_data[index:index + TILE_BYTES])
             for index in range(0, len(tile_data), TILE_BYTES)]
    image = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    shades = (
        (0, 0, 0, 0),
        (*tuple(round(channel * 0.48) for channel in colour), 255),
        (*tuple(round(channel * 0.76) for channel in colour), 255),
        (*colour, 255),
    )
    pixels = image.load()
    for tile_index, tile in enumerate(tiles):
        tile_x, tile_y = (tile_index % 2) * 8, (tile_index // 2) * 8
        for y, row in enumerate(tile):
            for x, value in enumerate(row):
                pixels[tile_x + x, tile_y + y] = shades[value]
    output = io.BytesIO()
    image.save(output, format="PNG", optimize=True)
    return output.getvalue()


@lru_cache(maxsize=6)
def _extract_cached(sha1: str, version: str, raw: bytes, gen2_offset: tuple[int, int] | None):
    # The SHA is part of the cache key and is checked again before any graphics are returned.
    if hashlib.sha1(raw).hexdigest() != sha1:
        return ()
    if version in GEN1_BADGE_GFX:
        bank, address = GEN1_BADGE_GFX[version]
        start = _rom_offset(bank, address)
        # Gen I stores each leader portrait immediately before its matching badge:
        # eight portrait tiles, then eight badge tiles in alternating four-tile groups.
        graphics = raw[start:start + 64 * TILE_BYTES]
        tile_starts = [(index * 8 + 4) * TILE_BYTES for index in range(BADGES_PER_REGION)]
    else:
        if gen2_offset is None:
            return ()
        bank, address = gen2_offset
        start = _rom_offset(bank, address)
        graphics = raw[start:start + 44 * TILE_BYTES]
        tile_starts = [index * 4 * TILE_BYTES for index in range(BADGES_PER_REGION)]
    if len(graphics) < BADGES_PER_REGION * 4 * TILE_BYTES:
        return ()
    return tuple(_badge_png(graphics[offset:offset + 4 * TILE_BYTES], BADGE_COLOURS[index])
                 for index, offset in enumerate(tile_starts))


def badge_images(emu) -> tuple[bytes, ...]:
    """Return the eight ROM-derived badge sprites for the active supported cartridge."""
    try:
        rom_path = Path(getattr(emu, "rom", ""))
        if not rom_path.is_file():
            return ()
        raw = rom_path.read_bytes()
        symbol = None
        if getattr(emu, "generation", 1) == 2:
            # Use the running Gen II profile, not a clean-ROM hash: randomized and
            # patched adventures retain the same verified symbol map and graphics layout.
            version = getattr(getattr(emu, "profile", None), "game", None) or getattr(
                getattr(emu, "data", None), "game", None)
            symbol = getattr(getattr(emu, "data", None), "symbols", {}).get("BadgeGFX")
            if version not in {"gold", "silver", "crystal"}:
                return ()
            if not isinstance(symbol, (list, tuple)) or len(symbol) != 2:
                return ()
            symbol = (int(symbol[0]), int(symbol[1]))
        else:
            # Red and Blue share the pokered graphics layout; Yellow has its own.
            # The selected game-data variant is already established by the emulator.
            try:
                from .game_data import current_variant
                version = current_variant()
            except (ImportError, RuntimeError):
                version = "red"
        return _extract_cached(hashlib.sha1(raw).hexdigest(), version, raw, symbol)
    except (OSError, TypeError, ValueError, IndexError):
        # Artwork is decorative: a missing or unreadable ROM must never stop the Live page.
        return ()



def badge_status(emu) -> dict:
    """Return safe diagnostics for the Live badge-art extraction pipeline."""
    try:
        rom_path = Path(getattr(emu, "rom", ""))
        generation = getattr(emu, "generation", 1)
        version = None
        symbol_available = True
        if generation == 2:
            version = getattr(getattr(emu, "profile", None), "game", None) or getattr(
                getattr(emu, "data", None), "game", None)
            symbols = getattr(getattr(emu, "data", None), "symbols", {})
            symbol = symbols.get("BadgeGFX") if isinstance(symbols, dict) else None
            symbol_available = isinstance(symbol, (list, tuple)) and len(symbol) == 2
        else:
            try:
                from .game_data import current_variant
                version = current_variant()
            except (ImportError, RuntimeError):
                version = "red"
            symbol_available = version in GEN1_BADGE_GFX
        images = badge_images(emu)
        return {
            "generation": generation,
            "game": version,
            "rom_available": rom_path.is_file(),
            "rom_size": rom_path.stat().st_size if rom_path.is_file() else 0,
            "symbol_available": symbol_available,
            "badge_count": len(images),
            "badge_sizes": [len(image) for image in images],
        }
    except Exception as error:
        return {"badge_count": 0, "error": type(error).__name__}
