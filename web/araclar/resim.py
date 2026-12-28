"""HTML'i WeasyPrint ile resme çevirir. Gerçek tarayıcı değildir; yerleşimi gözden geçirmek ve tanıtım resmi içindir.
python3 araclar/resim.py girdi.html cikti.png [genislik] [yukseklik] [koyu]"""
import re, sys, pathlib, tempfile, subprocess
from lxml import html as H
import weasyprint, logging
logging.getLogger('weasyprint').addHandler(logging.StreamHandler()) if 'gunluk' in sys.argv else None
girdi, cikti, W, HH, *k = sys.argv[1:] + ['1240', '900'][len(sys.argv) - 3:] if len(sys.argv) < 5 else sys.argv[1:]
koyu = 'koyu' in k
kok = pathlib.Path(__file__).resolve().parent.parent
css = (kok / 'src/ui/stil.css').read_text()
def degisken(blok): return dict(re.findall(r'(--[\w]+):\s*([^;]+);', blok))
acik = degisken(css[:css.index('@media')]); kv = {**acik, **degisken(css[css.index('@media'):css.index('* { box-sizing')])}
v = kv if koyu else acik
css = css[css.index('* { box-sizing'):]
css = re.sub(r'var\((--\w+)\)', lambda m: v[m[1]], css)
css = re.sub(r'@media \(max-width: (\d+)px\) \{(.*?)\n\}', lambda m: m[2] if int(W) <= int(m[1]) else '', css, flags=re.S)
css = re.sub(r'@media [^{]*\{.*?\n\}', '', css, flags=re.S)
# WeasyPrint değişken yazı tipini ve ara ağırlıkları tanımaz; üç ağırlık ayrı dosyaya çıkarılır.
f = kok / 'node_modules/@fontsource-variable/archivo/files'; o = pathlib.Path(tempfile.gettempdir()) / 'archivo-sabit'; o.mkdir(exist_ok=True); yazi = ''
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
for a, ad in (('latin', 'Archivo Sabit'), ('latin-ext', 'Archivo Ek')):
    for w in (400, 600, 700):
        y = o / f'{a}-{w}.ttf'
        if not y.exists():
            t = instantiateVariableFont(TTFont(f / f'archivo-{a}-wght-normal.woff2'), {'wght': w}); t.flavor = None
            for k in t['name'].names:
                if k.nameID in (1, 3, 4, 6, 16): t['name'].setName(f'ArchivoSabit-{a}-{w}', k.nameID, k.platformID, k.platEncID, k.langID)
            t['OS/2'].usWeightClass = w; t.save(y)
        yazi += f"@font-face{{font-family:'{ad}';font-weight:{w};src:url(file://{y})}}"
css = re.sub(r'font-weight: (\d+)', lambda m: 'font-weight: ' + ('400' if int(m[1]) < 500 else '600' if int(m[1]) < 650 else '700'), css)
css = re.sub(r'(button \{[^}]*?)min-height', r'\1height', css, count=1); css = re.sub(r'(\.kucuk \{ )min-height', r'\1height', css)
css = css.replace("'Archivo Variable', 'Segoe UI'", "'Archivo Sabit', 'Archivo Ek'")
d = H.fromstring(pathlib.Path(girdi).read_text())
# WeasyPrint sayfanın stil dosyasını satır içi SVG'ye uygulamaz; renkler öznitelik olarak yazılır.
for g in d.xpath('//*[contains(concat(" ",@class," ")," hat ")]'):
    s = g.get('class').split(); renk = next((v['--' + x] for x in s if x in ('kablo', 'g5', 'g2', 'g6')), v['--bilinmez'])
    for p in g:
        if p.tag == 'path': p.set('fill', 'none'); p.set('stroke', v['--yuzey'] if 'akis' in (p.get('class') or '') else renk)
        else: p.set('fill', v['--murekkep'])
        if 'akis' in (p.get('class') or ''): p.set('stroke-dasharray', '10 18')
        if 'soluk' in s: p.set('opacity', '0.18')
for p in d.xpath('//*[@class="lejant"]//path'): p.set('stroke', v['--bilinmez']); p.set('fill', 'none')
for x in d.xpath('//svg[@fill="currentColor" or @stroke="currentColor"]'):
    koyuda = x.xpath('ancestor::*[contains(@class,"ana-dugme") or contains(concat(" ",@class," ")," modem ")]')
    for n in ('fill', 'stroke'):
        if x.get(n) == 'currentColor': x.set(n, v['--dugmeYazi'] if koyuda else v['--murekkep'])
for b in d.xpath('//select'):
    sec = b.xpath('.//option[@selected]') or b.xpath('.//option')
    s = H.fromstring('<span class="secim"></span>'); s.text = (sec[0].text_content() if sec else '') + '  ▾'; s.set('class', 'secim'); b.getparent().replace(b, s)
ek = f"@page{{size:{W}px 1800px;margin:0;background:{v['--zemin']}}} .secim{{display:inline-flex;align-items:center;border:1px solid {v['--cizgi']};border-radius:8px;padding:0 10px;min-height:34px;font-weight:600}} .panel .secim{{display:flex;margin-top:4px;color:{v['--murekkep']}}} button svg,.kutu svg{{color:inherit}}"
with tempfile.TemporaryDirectory() as t:
    from weasyprint.text.fonts import FontConfiguration
    fc = FontConfiguration()
    weasyprint.HTML(string=H.tostring(d, encoding='unicode')).write_pdf(t + '/a.pdf', stylesheets=[weasyprint.CSS(string=yazi + css + ek, font_config=fc)], font_config=fc)
    subprocess.run(['pdftoppm', '-png', '-r', '144', '-singlefile', '-x', '0', '-y', '0', '-W', str(int(W) * 3 // 2), '-H', str(int(HH) * 3 // 2), t + '/a.pdf', cikti.removesuffix('.png')], check=True)
