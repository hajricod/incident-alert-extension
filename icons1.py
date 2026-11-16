import math, struct, zlib

def make_shield_bell_icon(size, filename):
    bg = (15, 23, 42, 255)       # #0f172a dark navy shield fill
    border = (56, 189, 248, 255) # #38bdf8 sky-blue shield outline
    bell = (248, 250, 252, 255)  # #f8fafc crisp white bell
    dot = (239, 68, 68, 255)     # #ef4444 red alert badge
    trans = (0, 0, 0, 0)

    rows = []
    for y in range(size):
        row = bytearray()
        ny = (y + 0.5) / size  # 0.0 to 1.0
        for x in range(size):
            nx = (x + 0.5) / size
            dx = abs(nx - 0.5)

            # Shield geometry: flat/curved top, straight upper sides, tapered bottom
            in_shield = False
            on_border = False
            if 0.08 <= ny <= 0.92:
                max_w = 0.38 if ny < 0.52 else 0.38 * (1.0 - ((ny - 0.52) / 0.40) ** 1.45)
                if dx <= max_w:
                    in_shield = True
                    bw = max(0.06, 1.6 / size)
                    if ny < 0.08 + bw or dx > max_w - bw:
                        on_border = True

            # Bell geometry inside shield
            in_bell = False
            if 0.30 <= ny <= 0.66:
                bell_w = 0.13 + max(0.0, (ny - 0.44) * 0.45)
                if dx <= bell_w and math.hypot(nx - 0.5, max(0.0, 0.42 - ny)) <= 0.16:
                    in_bell = True
            # Bell clapper at bottom
            if math.hypot(nx - 0.5, ny - 0.70) <= 0.055:
                in_bell = True

            # Red alert dot on upper-right of bell
            in_dot = math.hypot(nx - 0.65, ny - 0.31) <= 0.085

            if in_dot and in_shield:
                px = dot
            elif in_bell:
                px = bell
            elif on_border:
                px = border
            elif in_shield:
                px = bg
            else:
                px = trans

            row.extend(px)
        rows.append(bytes(row))

    raw = b"".join(rows)
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw))
        + chunk(b"IEND", b"")
    )
    with open(filename, "wb") as f:
        f.write(png)

for s in (16, 48, 128):
    make_shield_bell_icon(s, f"icon{s}.png")
print("Generated icon16.png, icon48.png, and icon128.png")
