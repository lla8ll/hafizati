#!/usr/bin/env python3
"""Regenerate only Hafizati's app-icon derivatives from the approved PNG."""
import hashlib
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "branding/original/hafizati.png"
OUT = ROOT / "public/assets"
EXPECTED_SHA = "9e69a3231012c9d438ebcae3b4e3e6e9e095ce856bb037072007be4ce11e7b0a"
if hashlib.sha256(SOURCE.read_bytes()).hexdigest() != EXPECTED_SHA:
    raise ValueError("Approved Hafizati artwork changed")
original = Image.open(SOURCE).convert("RGB")
if original.size != (1254, 1254):
    raise ValueError("Unexpected artwork dimensions")
for side in (16, 32, 180, 192, 512):
    original.resize((side, side), Image.Resampling.LANCZOS).save(
        OUT / f"icon{side}.png", optimize=True
    )
for side in (192, 512):
    # A 56% square's corners fit inside the platform's centered 80% circle.
    # Preserve all artwork under circle, squircle and rounded mask clipping.
    content_side = int(side * 0.56)
    maskable = Image.new("RGB", (side, side), "#07112E")
    offset = (side - content_side) // 2
    maskable.paste(original.resize((content_side, content_side), Image.Resampling.LANCZOS), (offset, offset))
    maskable.save(OUT / f"icon-maskable-{side}.png", optimize=True)
