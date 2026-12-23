"""Empaqueta dist-itch/ (npm run build:itch) en el zip que pide itch.io.

Por qué: itch.io abre el index.html de la raíz del zip; el build deja la TV como tv.html,
así que aquí se renombra. Límites de itch: 1000 archivos y 500 MB descomprimido (se comprueban).
Salida: client/itch/juego-miedo-itch.zip (no va al repo).
"""
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "dist-itch"
OUT = ROOT / "itch" / "juego-miedo-itch.zip"
MAX_FILES, MAX_BYTES = 1000, 500 * 1024 * 1024


def main() -> int:
    tv = SRC / "tv.html"
    if not tv.is_file():
        print(f"Falta {tv}: corre primero 'vite build --mode itch'.", file=sys.stderr)
        return 1
    files = [p for p in SRC.rglob("*") if p.is_file()]
    total = sum(p.stat().st_size for p in files)
    if len(files) > MAX_FILES or total > MAX_BYTES:
        print(f"Pasa el límite de itch: {len(files)} archivos, {total / 2**20:.1f} MB.", file=sys.stderr)
        return 1
    OUT.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
        for p in files:
            name = p.relative_to(SRC).as_posix()
            z.write(p, "index.html" if name == "tv.html" else name)
    print(f"ok {OUT} ({len(files)} archivos, {total / 2**20:.1f} MB sin comprimir, {OUT.stat().st_size / 2**20:.1f} MB zip)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
