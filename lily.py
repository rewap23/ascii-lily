#!/usr/bin/env python3
"""A blooming ASCII lily, drawn entirely with the words "I LOVE YOU".

Run:  python3 lily.py            (animated bloom)
      python3 lily.py --static   (just print the finished flower)
      python3 lily.py --no-color (plain text, no ANSI colors)
"""
import math
import sys
import time

TEXT = "ILOVEYOU"
W, H = 72, 44          # canvas size in characters
CX, CY = W // 2, 15    # flower center
ASPECT = 2.0           # terminal cells are ~2x taller than wide
R_FULL = 12.5          # petal length when fully open

USE_COLOR = "--no-color" not in sys.argv

# 256-color palette (works in macOS Terminal, iTerm2, VS Code, etc.)
C_PETAL_IN = 211
C_PETAL_OUT = 205
C_RIB = 225
C_EDGE = 168
C_TIP = 218
C_SPOT = 125
C_STAMEN = 230
C_ANTHER = 166
C_CENTER = 220
C_STEM = 34
C_LEAF_LIGHT = 70
C_LEAF_DARK = 28
C_CAPTION = 198


def clamp(x, lo=0.0, hi=1.0):
    return max(lo, min(hi, x))


def ease(x):
    x = clamp(x)
    return x * x * (3 - 2 * x)


def wrap(a):
    return (a + math.pi) % (2 * math.pi) - math.pi


def letter(x, y, shift=0):
    # Rows read left-to-right as "ILOVEYOUILOVEYOU..."
    return TEXT[(x + y * 3 + shift) % len(TEXT)]


def stem_x(y):
    return CX + round(1.5 * math.sin((y - CY) / 5.0))


LEAVES = [  # (base row, angle in degrees, length, half-width)
    (CY + 17, 150, 11.0, 2.2),
    (CY + 22, 30, 12.0, 2.4),
]


def render(progress, shift=0):
    grid = [[(" ", None) for _ in range(W)] for _ in range(H)]

    def put(x, y, ch, color):
        if 0 <= x < W and 0 <= y < H:
            grid[y][x] = (ch, color)

    stem_g = ease(progress / 0.35)
    bud = ease((progress - 0.30) / 0.20)
    opened = ease((progress - 0.50) / 0.50)

    # ---- stem (reads "I L O V E Y O U" top to bottom) ----
    top_y = (H - 1) - stem_g * (H - 1 - CY)
    for y in range(CY + 1, H):
        if y >= top_y:
            xs = stem_x(y)
            put(xs, y, TEXT[(y + shift) % len(TEXT)], C_STEM)
            put(xs + 1, y, TEXT[(y + 4 + shift) % len(TEXT)], C_STEM)

    # ---- leaves ----
    for by, deg, L, Lw in LEAVES:
        grow = clamp((by - top_y) / 6.0)
        if grow <= 0:
            continue
        a = math.radians(deg)
        bx = stem_x(by) + 0.5
        Ld, Lwd = L * grow, Lw * grow
        for y in range(H):
            for x in range(W):
                dx = (x - bx) / ASPECT
                dy = by - y
                u = dx * math.cos(a) + dy * math.sin(a)
                v = -dx * math.sin(a) + dy * math.cos(a)
                v -= 0.035 * u * u * (1 if 90 < deg < 270 else -1)  # gentle droop
                if 0 < u < Ld and abs(v) < Lwd * math.sin(math.pi * u / Ld):
                    put(x, y, letter(x, y, shift), C_LEAF_LIGHT if v > 0 else C_LEAF_DARK)

    # ---- flower: a bud whose six petals fan open ----
    if bud > 0:
        size = R_FULL * (0.40 * bud + 0.55 * opened)
        maxw = 0.28 + (math.pi / 6 * 0.80 - 0.28) * opened
        pad = int(size * ASPECT) + 2
        for y in range(max(0, CY - int(size) - 2), min(H, CY + int(size) + 2)):
            for x in range(max(0, CX - pad), min(W, CX + pad)):
                dx = (x - CX) / ASPECT
                dy = CY - y
                r = math.hypot(dx, dy)
                theta = math.atan2(dy, dx)
                best = None
                for k in range(6):
                    final = math.pi / 2 + k * math.pi / 3
                    axis = math.pi / 2 + wrap(final - math.pi / 2) * opened
                    layer = k % 2              # 0 = inner petals (drawn on top)
                    sz = size * (1.0 if layer == 0 else 0.92)
                    if r > sz or sz <= 0:
                        continue
                    t = r / sz
                    w = maxw * math.sin(math.pi * t ** 0.75) ** 0.7  # pointed tip
                    d = abs(wrap(theta - axis))
                    if d < w:
                        cand = (layer, d / w, t)
                        if best is None or cand < best:
                            best = cand
                if best is None:
                    continue
                layer, s, t = best
                color = C_PETAL_IN if layer == 0 else C_PETAL_OUT
                if s < 0.18:
                    color = C_RIB
                elif s > 0.82:
                    color = C_EDGE
                if t > 0.86:
                    color = C_TIP
                if 0.18 < t < 0.55 and 0.2 < s < 0.8 and (x * 7 + y * 13) % 9 == 0 and opened > 0.4:
                    color = C_SPOT  # stargazer freckles
                put(x, y, letter(x, y, shift), color)

        # stamens + heart center
        if opened > 0.5:
            reach = size * 0.55 * ease((opened - 0.5) / 0.5)
            for j in range(6):
                ang = math.pi / 2 + math.pi / 6 + j * math.pi / 3
                steps = int(reach * 2)
                for i in range(1, steps + 1):
                    s = reach * i / max(steps, 1)
                    px = round(CX + math.cos(ang) * s * ASPECT)
                    py = round(CY - math.sin(ang) * s)
                    if i == steps:
                        put(px, py, "♥", C_ANTHER)
                    else:
                        put(px, py, letter(px, py, shift).lower(), C_STAMEN)
        if opened > 0.3:
            put(CX, CY, "♥", C_CENTER)
            put(CX - 1, CY, "♥", C_CENTER)
            put(CX + 1, CY, "♥", C_CENTER)

    return grid


def to_text(grid, caption=""):
    lines = []
    for row in grid:
        out, cur = [], None
        for ch, color in row:
            if USE_COLOR and color != cur:
                out.append("\033[0m" if color is None else f"\033[1;38;5;{color}m")
                cur = color
            out.append(ch)
        if USE_COLOR:
            out.append("\033[0m")
        lines.append("".join(out).rstrip())
    cap = caption.center(W)
    if USE_COLOR:
        cap = f"\033[1;38;5;{C_CAPTION}m{cap}\033[0m"
    lines.append("")
    lines.append(cap)
    return "\n".join(lines)


def main():
    message = "I  LOVE  YOU  ♥"
    if "--static" in sys.argv:
        print(to_text(render(1.0), message))
        return

    out = sys.stdout
    out.write("\033[2J\033[?25l")  # clear screen, hide cursor
    try:
        frames = 120
        for i in range(frames):
            out.write("\033[H" + to_text(render(i / (frames - 1))))
            out.flush()
            time.sleep(0.045)
        # type the message, then let the words shimmer through the petals
        for s in range(80):
            typed = message[: min(len(message), s // 2 + 1)]
            out.write("\033[H" + to_text(render(1.0, shift=s // 3), typed))
            out.flush()
            time.sleep(0.07)
    except KeyboardInterrupt:
        pass
    finally:
        out.write("\033[?25h\n")
        out.flush()


if __name__ == "__main__":
    main()
