import math, struct, zlib

def make_icon(size, filename):
    bg = (15, 23, 42, 255)       # #0f172a dark slate
    ring = (56, 189, 248, 255)   # #38bdf8 sky blue
    core = (239, 68, 68, 255)    # #ef4444 alert red
    trans = (0, 0, 0, 0)

    c = (size - 1) / 2.0
    r_outer = size * 0.46
    r_ring1 = size * 0.34
    r_ring2 = size * 0.22
    r_dot = size * 0.11

    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            d = math.hypot(x - c, y - c)
            if d > r_outer:
                px = trans
            elif abs(d - r_ring1) < max(1.0, size * 0.035) or abs(d - r_ring2) < max(0.8, size * 0.025):
                px = ring
            elif d <= r_dot:
                px = core
            else:
                px = bg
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
    make_icon(s, f"icon{s}.png")
print("Created icon16.png, icon48.png, and icon128.png")
