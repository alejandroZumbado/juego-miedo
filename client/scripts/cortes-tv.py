"""TV without network: short cut, more than 2 minutes, and a house that is gone. Muted, no sound.
Run from client/: `python scripts/cortes-tv.py [case ...]`. Every case has its own server, page and bots
and all run at once; the total is set by the real 2-minute window (~3.5 min). Exit code 0 = all good."""
import json, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright

# Past the server's RECONNECT_SECONDS (120): the TV's seat is really gone.
LONG = 135
# Seat gone, but the page is still trying: the server answers "expired" instead of the page giving up first.
EDGE = 123


class House:
    def __init__(self, port):
        self.url = f"http://127.0.0.1:{port + 2}/tv.html?mapa=2d"
        self.proc = subprocess.Popen(["node", "--import", "tsx", "scripts/cortes-tv-casa.ts", str(port)],
                                     stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8")
        self.read()

    def read(self):
        for line in self.proc.stdout:
            if line.startswith("{"):
                return json.loads(line)
        raise RuntimeError("la casa de prueba se cerró")

    def do(self, order):
        self.proc.stdin.write(order + "\n")
        self.proc.stdin.flush()
        answer = self.read()
        assert answer["ok"], f"{order}: {answer}"
        return answer["valor"]

    def close(self):
        self.proc.stdin.close()
        self.proc.wait(10)


def run(case):
    name, port, net, seconds, gone, render, reload = case
    lines, bad = [], []
    house = House(port)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(args=["--mute-audio"])
            page = browser.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(house.url)
            page.wait_for_function("document.getElementById('code').textContent.length > 0", timeout=60000)
            code = page.inner_text("#code")
            for bot in ("Ana", "Beto", "Caro"):
                house.do(f"bot {code} {bot}")
            page.wait_for_function("document.querySelectorAll('#players li').length === 3")
            page.click("#start")
            page.wait_for_function("document.getElementById('tv').dataset.phase === 'explorando'")
            time.sleep(6)  # the SDK only reconnects rooms older than 5 s
            if render:
                house.do("render")
            house.do(f"red {net}")
            time.sleep(seconds)
            during = page.inner_text("#status")
            if gone:
                house.do("reinicia")
            house.do("red ok")
            back = time.time()
            if reload:
                page.reload()

            def check(what, js, limit):
                try:
                    page.wait_for_function(js, timeout=limit * 1000)
                    lines.append(f"  OK  {what} ({time.time() - back:.0f} s tras volver la red)")
                except Exception:
                    bad.append(what)
                    lines.append(f"  MAL {what}; en pantalla: {page.inner_text('#status')!r}, sala {page.inner_text('#code')!r}")

            if gone:
                check("salida clara", "document.getElementById('new-house')?.checkVisibility() === true", 60)
                if not bad:
                    page.click("#new-house")
                    check("abre otra casa con otro código", f"!['', '{code}'].includes(document.getElementById('code').textContent) && document.getElementById('status').textContent === ''", 20)
            else:
                # Live again = a new arrival shows up, not just a clean status line.
                house.do(f"bot {code} Dani")
                check("vuelve a la misma sala y la ve en vivo", "document.querySelectorAll('#players li').length === 4 && document.getElementById('status').textContent === ''", 60)
                if page.inner_text("#code") != code:
                    bad.append("otra sala")
                    lines.append("  MAL cambió de sala")
                lines.append(f"      partida: {house.do('estado')}")
            lines.append(f"      durante el corte: {during!r}")
            if errors:
                bad.append("errores")
                lines.append(f"  MAL errores de página: {errors[:3]}")
            browser.close()
    except Exception as err:
        bad.append("prueba")
        lines.append(f"  MAL la prueba falló: {err}")
    finally:
        house.close()
    print(f"{'BIEN' if not bad else 'FALLA'} {name}\n" + "\n".join(lines), flush=True)
    return not bad


# name, first port, kind of cut, seconds, room gone, like Render, reload the page
CASES = {
    "corto": ("corte corto (15 s)", 3100, "cortada", 15, False, False, False),
    "corto-mudo": ("corte corto sin aviso (20 s)", 3110, "muda", 20, False, False, False),
    "largo": (f"corte largo ({EDGE} s)", 3120, "cortada", EDGE, False, True, False),
    "largo-mudo": (f"corte largo sin aviso ({LONG} s)", 3130, "muda", LONG, False, True, False),
    "recarga": (f"corte largo y recargar la página ({LONG} s)", 3140, "cortada", LONG, False, True, True),
    "sin-sala": ("la sala desapareció (15 s)", 3150, "cortada", 15, True, False, False),
    "sin-sala-render": ("la sala desapareció, respuesta como Render (15 s)", 3160, "cortada", 15, True, True, False),
}

if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    chosen = [CASES[c] for c in (sys.argv[1:] or CASES)]
    with ThreadPoolExecutor(len(chosen)) as pool:
        results = list(pool.map(run, chosen))
    print(f"{sum(results)} de {len(results)} bien")
    sys.exit(0 if all(results) else 1)
