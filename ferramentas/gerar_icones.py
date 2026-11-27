"""Gera os ícones PNG do app (sem dependências externas).
Uso: python -I ferramentas/gerar_icones.py   (a partir da pasta Estudos)
Desenho: fundo verde-azulado com dois flashcards brancos sobrepostos e um check.
"""
import os
import struct
import zlib

BG = (15, 118, 110)
CARD = (255, 255, 255)
CARD2 = (204, 235, 231)
CHECK = (15, 118, 110)


def png(path, w, h, px):
    raw = bytearray()
    for y in range(h):
        raw.append(0)
        for x in range(w):
            raw.extend(px[y * w + x])
    def chunk(t, d):
        c = struct.pack('>I', len(d)) + t + d
        return c + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    data = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
    data += chunk(b'IDAT', zlib.compress(bytes(raw), 9)) + chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(data)


def dentro_ret(x, y, x0, y0, x1, y1, r):
    if x < x0 or x > x1 or y < y0 or y > y1:
        return False
    cx = min(max(x, x0 + r), x1 - r)
    cy = min(max(y, y0 + r), y1 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def dist_seg(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    qx, qy = ax + t * dx, ay + t * dy
    return ((px - qx) ** 2 + (py - qy) ** 2) ** 0.5


def desenhar(n, arredondado=True, escala=1.0):
    px = []
    raio_bg = n * 0.22 if arredondado else 0
    s = n * escala
    o = (n - s) / 2
    def P(v):
        return o + v * s
    for y in range(n):
        for x in range(n):
            fx, fy = x + 0.5, y + 0.5
            if arredondado and not dentro_ret(fx, fy, 0, 0, n, n, raio_bg):
                px.append((0, 0, 0, 0))
                continue
            cor = BG
            # card de trás
            if dentro_ret(fx, fy, P(0.30), P(0.20), P(0.82), P(0.66), s * 0.06):
                cor = CARD2
            # card da frente
            if dentro_ret(fx, fy, P(0.18), P(0.34), P(0.70), P(0.80), s * 0.06):
                cor = CARD
                # check
                if (dist_seg(fx, fy, P(0.30), P(0.57), P(0.40), P(0.67)) < s * 0.035 or
                        dist_seg(fx, fy, P(0.40), P(0.67), P(0.58), P(0.47)) < s * 0.035):
                    cor = CHECK
            px.append((*cor, 255))
    return px


def main():
    base = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'icons')
    os.makedirs(base, exist_ok=True)
    for n in (192, 512, 180):
        png(os.path.join(base, f'icon-{n}.png'), n, n, desenhar(n, arredondado=(n != 180)))
    png(os.path.join(base, 'icon-maskable-512.png'), 512, 512, desenhar(512, arredondado=False, escala=0.72))
    print('ícones gerados em', os.path.normpath(base))


if __name__ == '__main__':
    main()
