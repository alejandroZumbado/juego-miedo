"""Genera los iconos de Play Store de juego-miedo (3 variantes).

Por qué en código: el nombre del juego es provisional y el arte puede cambiar;
regenerar es correr este script. Sin texto en el icono a propósito.

Salidas por variante <v> (vela | cerradura | campana):
  icon_<v>_512.png              icono Play Store, 512x512, opaco (sin alfa útil)
  adaptive_<v>_foreground.png   432x432 con transparencia, forma dentro del círculo seguro de 264 px
  adaptive_<v>_background.png   432x432 opaco (paño con viñeta)
  preview_<v>_48.png            control de legibilidad a 48 px
Uso: python make_icons.py [carpeta_salida]
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageChops

# Paleta del juego (client/src/styles/main.css): no inventar colores nuevos.
BAIZE_DEEP = (17, 28, 24)
BAIZE = (28, 45, 39)
BRASS = (201, 162, 82)
BRASS_DARK = (122, 92, 38)
ENAMEL = (239, 230, 208)
OXBLOOD = (143, 45, 45)
INK = (12, 10, 9)

SS = 4  # supersampling: se dibuja a 4x y se reduce para bordes limpios


def background(size: int) -> Image.Image:
    """Paño oscuro con viñeta: claro en el centro, casi negro en los bordes."""
    big = size * SS
    img = Image.new("RGB", (big, big), BAIZE_DEEP)
    glow = Image.new("L", (big, big), 0)
    d = ImageDraw.Draw(glow)
    r = int(big * 0.42)
    c = big // 2
    d.ellipse((c - r, c - r, c + r, c + r), fill=255)
    glow = glow.filter(ImageFilter.GaussianBlur(big * 0.18))
    img = Image.composite(Image.new("RGB", (big, big), BAIZE), img, glow)
    return img.resize((size, size), Image.Resampling.LANCZOS)


def halo(big: int, cx: float, cy: float, r: float, color, strength=255) -> Image.Image:
    """Capa RGBA con un halo suave (la única 'luz' del icono)."""
    layer = Image.new("RGBA", (big, big), color + (0,))
    mask = Image.new("L", (big, big), 0)
    ImageDraw.Draw(mask).ellipse((cx - r, cy - r, cx + r, cy + r), fill=strength)
    mask = mask.filter(ImageFilter.GaussianBlur(r * 0.55))
    layer.putalpha(mask)
    return layer


def vertical_gradient(w: int, h: int, top, bottom) -> Image.Image:
    g = Image.new("RGB", (1, h))
    for y in range(h):
        t = y / max(1, h - 1)
        g.putpixel((0, y), tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)))
    return g.resize((w, h))


def horizontal_gradient(w: int, h: int, left, mid, right) -> Image.Image:
    """Brillo de metal/cera: oscuro-claro-oscuro de izquierda a derecha."""
    g = Image.new("RGB", (w, 1))
    for x in range(w):
        t = x / max(1, w - 1)
        a, b, u = (left, mid, t / 0.38) if t < 0.38 else (mid, right, (t - 0.38) / 0.62)
        g.putpixel((x, 0), tuple(int(a[i] + (b[i] - a[i]) * min(1, u)) for i in range(3)))
    return g.resize((w, h))


def paste_shape(canvas: Image.Image, fill: Image.Image, mask: Image.Image):
    canvas.alpha_composite(Image.merge("RGBA", (*fill.convert("RGB").split(), mask)))


# ---------- motivos: dibujan sobre un lienzo RGBA cuadrado de lado `big` ----------
# Coordenadas en fracciones del lado para que el mismo motivo sirva al 512 y al adaptive.

def motif_vela(big: int) -> Image.Image:
    """Vela casi consumida con una gota de sangre de buey: la 'última vela' de la cápsula 1."""
    c = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    f = lambda v: int(v * big)
    c.alpha_composite(halo(big, f(0.5), f(0.36), f(0.30), BRASS, 170))
    # cuerpo de cera
    x0, x1, y0, y1 = f(0.38), f(0.62), f(0.47), f(0.80)
    m = Image.new("L", (big, big), 0)
    d = ImageDraw.Draw(m)
    d.rounded_rectangle((x0, y0, x1, y1), radius=f(0.02), fill=255)
    d.ellipse((x0, y0 - f(0.03), x1, y0 + f(0.03)), fill=255)  # borde superior redondeado
    wax = horizontal_gradient(big, big, (150, 138, 112), ENAMEL, (96, 86, 68))
    paste_shape(c, wax, m)
    # cera derretida: chorreón lateral
    m2 = Image.new("L", (big, big), 0)
    d2 = ImageDraw.Draw(m2)
    d2.rounded_rectangle((f(0.405), y0 - f(0.01), f(0.445), f(0.60)), radius=f(0.02), fill=255)
    paste_shape(c, Image.new("RGB", (big, big), ENAMEL), m2)
    # gota roja (única nota de rojo)
    m3 = Image.new("L", (big, big), 0)
    d3 = ImageDraw.Draw(m3)
    d3.rounded_rectangle((f(0.555), y0, f(0.585), f(0.66)), radius=f(0.015), fill=255)
    d3.ellipse((f(0.548), f(0.645), f(0.592), f(0.69)), fill=255)
    paste_shape(c, Image.new("RGB", (big, big), OXBLOOD), m3)
    # plato de latón
    m4 = Image.new("L", (big, big), 0)
    ImageDraw.Draw(m4).ellipse((f(0.26), f(0.77), f(0.74), f(0.85)), fill=255)
    paste_shape(c, horizontal_gradient(big, big, BRASS_DARK, BRASS, BRASS_DARK), m4)
    # mecha
    ImageDraw.Draw(c).line((f(0.5), y0 - f(0.025), f(0.505), f(0.43)), fill=INK + (255,), width=f(0.012))
    # llama: gota alargada, núcleo claro
    flame = Image.new("L", (big, big), 0)
    fd = ImageDraw.Draw(flame)
    fd.ellipse((f(0.455), f(0.30), f(0.545), f(0.43)), fill=255)
    fd.polygon([(f(0.458), f(0.355)), (f(0.505), f(0.17)), (f(0.542), f(0.355))], fill=255)
    flame = flame.filter(ImageFilter.GaussianBlur(f(0.004)))
    paste_shape(c, Image.new("RGB", (big, big), BRASS), flame)
    core = Image.new("L", (big, big), 0)
    ImageDraw.Draw(core).ellipse((f(0.478), f(0.33), f(0.522), f(0.415)), fill=255)
    core = core.filter(ImageFilter.GaussianBlur(f(0.008)))
    paste_shape(c, Image.new("RGB", (big, big), ENAMEL), core)
    return c


def motif_cerradura(big: int) -> Image.Image:
    """Placa de cerradura de latón; por el ojo de la llave mira un ojo rojo."""
    c = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    f = lambda v: int(v * big)
    c.alpha_composite(halo(big, f(0.5), f(0.5), f(0.34), BRASS, 110))
    # placa (escudo) ovalada
    m = Image.new("L", (big, big), 0)
    ImageDraw.Draw(m).ellipse((f(0.29), f(0.17), f(0.71), f(0.83)), fill=255)
    paste_shape(c, horizontal_gradient(big, big, BRASS_DARK, (232, 198, 120), BRASS_DARK), m)
    # bisel interior
    ImageDraw.Draw(c).ellipse((f(0.315), f(0.195), f(0.685), f(0.805)), outline=BRASS_DARK + (255,), width=f(0.008))
    # tornillos
    for y in (0.25, 0.75):
        ImageDraw.Draw(c).ellipse((f(0.485), f(y - 0.015), f(0.515), f(y + 0.015)), fill=BRASS_DARK + (255,))
    # ojo de la llave (negro)
    k = Image.new("L", (big, big), 0)
    kd = ImageDraw.Draw(k)
    kd.ellipse((f(0.425), f(0.36), f(0.575), f(0.51)), fill=255)
    kd.polygon([(f(0.455), f(0.47)), (f(0.545), f(0.47)), (f(0.575), f(0.66)), (f(0.425), f(0.66))], fill=255)
    paste_shape(c, Image.new("RGB", (big, big), INK), k)
    # ojo que mira: iris rojo con brillo, recortado por el agujero
    eye = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    eye.alpha_composite(halo(big, f(0.5), f(0.435), f(0.07), OXBLOOD, 255))
    ed = ImageDraw.Draw(eye)
    ed.ellipse((f(0.462), f(0.397), f(0.538), f(0.473)), fill=(190, 60, 55, 255))
    ed.ellipse((f(0.484), f(0.419), f(0.516), f(0.451)), fill=INK + (255,))
    ed.ellipse((f(0.498), f(0.41), f(0.512), f(0.424)), fill=ENAMEL + (255,))
    eye.putalpha(ImageChops.multiply(eye.getchannel("A"), k))
    c.alpha_composite(eye)
    return c


def motif_campana(big: int) -> Image.Image:
    """Campana de servicio (tablero de campanas del juego) con una grieta roja."""
    c = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    f = lambda v: int(v * big)
    c.alpha_composite(halo(big, f(0.5), f(0.48), f(0.33), BRASS, 130))
    # soporte (muelle) arriba
    d = ImageDraw.Draw(c)
    d.arc((f(0.44), f(0.14), f(0.56), f(0.26)), 180, 360, fill=BRASS_DARK + (255,), width=f(0.018))
    d.rectangle((f(0.49), f(0.19), f(0.51), f(0.27)), fill=BRASS_DARK + (255,))
    # cuerpo: hombros redondos + falda abierta
    m = Image.new("L", (big, big), 0)
    md = ImageDraw.Draw(m)
    md.ellipse((f(0.37), f(0.25), f(0.63), f(0.45)), fill=255)
    md.polygon([(f(0.37), f(0.36)), (f(0.63), f(0.36)), (f(0.70), f(0.66)), (f(0.30), f(0.66))], fill=255)
    md.ellipse((f(0.24), f(0.62), f(0.76), f(0.72)), fill=255)
    paste_shape(c, horizontal_gradient(big, big, BRASS_DARK, (236, 204, 128), BRASS_DARK), m)
    # boca de la campana en sombra
    ImageDraw.Draw(c).ellipse((f(0.28), f(0.655), f(0.72), f(0.715)), fill=(60, 44, 18, 255))
    # badajo
    ImageDraw.Draw(c).ellipse((f(0.465), f(0.69), f(0.535), f(0.76)), fill=BRASS_DARK + (255,))
    # grieta roja (zig-zag), recortada al cuerpo
    cr = Image.new("L", (big, big), 0)
    pts = [(0.56, 0.30), (0.53, 0.40), (0.575, 0.47), (0.535, 0.56), (0.57, 0.66)]
    ImageDraw.Draw(cr).line([(f(x), f(y)) for x, y in pts], fill=255, width=f(0.016), joint="curve")
    cr = ImageChops.multiply(cr, m)
    paste_shape(c, Image.new("RGB", (big, big), OXBLOOD), cr)
    return c


MOTIFS = {"vela": motif_vela, "cerradura": motif_cerradura, "campana": motif_campana}
# La cerradura es estrecha: se agranda para que se lea a 48 px (cabe igual en la zona segura).
SCALE_512 = {"vela": 1.0, "cerradura": 1.18, "campana": 1.0}
SCALE_ADAPTIVE = {"vela": 0.80, "cerradura": 0.90, "campana": 0.80}


def render_motif(fn, size: int, scale: float) -> Image.Image:
    """Dibuja el motivo a `size`, reducido a `scale` y centrado (para la zona segura)."""
    big = size * SS
    inner = int(big * scale)
    m = fn(inner)
    canvas = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    off = (big - inner) // 2
    if off < 0:  # escala > 1: recortar el centro del motivo agrandado
        m = m.crop((-off, -off, -off + big, -off + big))
        off = 0
    canvas.alpha_composite(m, (off, off))
    return canvas.resize((size, size), Image.Resampling.LANCZOS)


def main(out: Path):
    out.mkdir(parents=True, exist_ok=True)
    for name, fn in MOTIFS.items():
        # Play Store 512: opaco. Escala 1.0: los motivos ya dejan ~15% de margen.
        icon = background(512).convert("RGBA")
        icon.alpha_composite(render_motif(fn, 512, SCALE_512[name]))
        icon = icon.convert("RGB")  # sin canal alfa: Play pide opaco
        icon.save(out / f"icon_{name}_512.png")
        icon.resize((48, 48), Image.Resampling.LANCZOS).save(out / f"preview_{name}_48.png")
        # Adaptive: capa 432; el motivo (que ocupa ~70% de su lienzo) se escala para
        # quedar dentro del círculo seguro de 264 px (61% de 432).
        background(432).save(out / f"adaptive_{name}_background.png")
        render_motif(fn, 432, SCALE_ADAPTIVE[name]).save(out / f"adaptive_{name}_foreground.png")
    print("ok", out)


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent / "variantes")
