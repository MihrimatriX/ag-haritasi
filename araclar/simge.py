"""Uygulama simgesini (uygulama.ico) web/public/simge.svg ile aynı çizimden üretir. 24 px ve altında çizgiler kalınlaşır, bir kablo eksilir.
python3 araclar/simge.py"""
import pathlib
from PIL import Image, ImageDraw
kok = pathlib.Path(__file__).resolve().parent.parent
TAM = dict(kutu=(11, 11, 39, 22), hat=[((36, 22), 31, 53, 6, '#4f86f0'), ((28, 22), 42, 53, 5, '#e2508f'), ((20, 22), 53, 53, 4, '#d9a032')])
KUCUK = dict(kutu=(9, 9, 43, 23), hat=[((36, 22), 34, 56, 9, '#4f86f0'), ((19, 22), 51, 56, 9, '#e2508f')])
def ciz(n):
    s = 2048; k = s / 64; im = Image.new('RGBA', (s, s)); d = ImageDraw.Draw(im); t = KUCUK if n <= 24 else TAM
    d.rounded_rectangle((0, 0, s - 1, s - 1), 14 * k, '#14202b')
    for (x, y), alt, son, w, renk in t['hat']:
        r = 7; p = [(x, y), (x, alt - r)]
        for i in range(161):  # kübik yerine ikinci derece eğri: arayüzdeki kablolarla aynı kıvrım
            u = i / 160; p.append(((1 - u) ** 2 * x + 2 * (1 - u) * u * x + u * u * (x + r), (1 - u) ** 2 * (alt - r) + 2 * (1 - u) * u * alt + u * u * alt))
        d.line([(x * k, y * k), (x * k, (alt - r) * k)], fill=renk, width=round(w * k)); d.line([((x + r) * k, alt * k), (son * k, alt * k)], fill=renk, width=round(w * k))
        for a, b in p[1:]: d.ellipse([(a - w / 2) * k, (b - w / 2) * k, (a + w / 2) * k, (b + w / 2) * k], fill=renk)
    a, b, c, e = t['kutu']; d.rounded_rectangle((a * k, b * k, c * k, e * k), 3 * k, '#ffffff')
    return im.resize((n, n), Image.LANCZOS)
boylar = [256, 128, 64, 48, 40, 32, 24, 20, 16]; r = [ciz(n) for n in boylar]
r[0].save(kok / 'src/AgHaritasi.App/uygulama.ico', append_images=r[1:], sizes=[(n, n) for n in boylar])
