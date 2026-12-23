"""Iconos web (PWA, favicon, iPhone) de juego-miedo, sacados del icono elegido.

Por qué un script aparte: reutiliza el motivo de make_icons.py (cerradura con ojo,
elegida por Alejandro 2026-12-16) sin rediseñar; si el arte cambia, se corre otra vez.

Salidas en client/public/icons/ (Vite las copia tal cual a dist/icons/):
  icon-192.png, icon-512.png            purpose "any": mismo encuadre que el icono de Play
  maskable-192.png, maskable-512.png    purpose "maskable": motivo más chico para que
                                        Android pueda recortarlo en círculo/gota sin cortar la cerradura
  apple-touch-icon.png (180)            iPhone "Agregar a inicio": opaco, iOS redondea solo
  favicon.ico (16/32/48)                pestaña del navegador
Uso: python make_web_icons.py
"""
from pathlib import Path
from PIL import Image

from make_icons import background, render_motif, motif_cerradura, SCALE_512

OUT = Path(__file__).resolve().parents[3] / "client" / "public" / "icons"

# Zona segura maskable = círculo de 80% del lado. Con 1.0 el motivo queda en ~70%
# (medido a ojo en el recorte circular de preview), con margen para el ojo rojo.
SCALE_MASKABLE = 1.0


def opaque_icon(size: int, scale: float) -> Image.Image:
    """Fondo de paño + motivo, sin alfa (los launchers ponen negro en lo transparente)."""
    icon = background(size).convert("RGBA")
    icon.alpha_composite(render_motif(motif_cerradura, size, scale))
    return icon.convert("RGB")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for size in (192, 512):
        opaque_icon(size, SCALE_512["cerradura"]).save(OUT / f"icon-{size}.png", optimize=True)
        opaque_icon(size, SCALE_MASKABLE).save(OUT / f"maskable-{size}.png", optimize=True)
    opaque_icon(180, SCALE_512["cerradura"]).save(OUT / "apple-touch-icon.png", optimize=True)
    # Favicon dibujado a 256 y reducido: a 16 px el ojo rojo aún se distingue.
    opaque_icon(256, SCALE_512["cerradura"]).save(OUT / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    print("ok", OUT)


if __name__ == "__main__":
    main()
