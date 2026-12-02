"""Writes decor, rugs and room textures into mansion-prueba.json (keeps rooms/furniture/doors).
Each room tells a small story so it reads as lived-in, not as a furniture catalog.
Coordinates are local to the room (0..8 x, 0..6 z); north wall z=0 faces the camera.
"""
import json, sys

dims_path, scen_path = sys.argv[1:]
dims = {}
for line in open(dims_path):
    aid, w, d, h = line.split()
    dims[aid] = (float(w), float(d), float(h))  # last line wins (big furniture reconverted)
dims["stairs_01"] = (1.3, 3.0, 2.8)
dims["wooden_table_02"] = (1.134, 0.706, 0.8)

scen = json.load(open(scen_path, encoding="utf-8"))

TABLE = 0.8       # wooden_table_02 top
COMMODE = 1.21    # GothicCommode_01 top
CONSOLE = 0.95
SIDE = 0.55
SIDE_TALL = 0.76
WALL_ART = 0.12   # just in front of the north wall face


def d(m, x, z, giro=0, y=None, solido=None):
    out = {"modelo": m.lower(), "x": x, "z": z, "giro": giro}
    if y is not None:
        out["y"] = y
    if solido is not None:
        out["solido"] = solido
    return out


rooms = {
    # Study: someone left mid-sentence; lamp still on the desk, glasses beside the books.
    "estudio": dict(piso=None, pared=None, deco=[
        d("ClassicConsole_01", 0.45, 2.5, 90),
        d("WoodenChair_01", 1.25, 2.5, 270),
        d("vintage_oil_lamp", 0.45, 1.95, 0, CONSOLE),
        d("book_encyclopedia_set_01", 0.45, 2.85, 90, CONSOLE),
        d("round_spectacles", 0.5, 2.4, 30, CONSOLE),
        d("wooden_bookshelf_worn", 1.6, 0.45),
        d("wooden_bookshelf_worn", 6.6, 0.45),
        d("mantel_clock_01", 4.0, 0.55, 0, COMMODE),
        d("fancy_picture_frame_02", 4.0, WALL_ART, 0, 1.45),
        d("ArmChair_01", 7.2, 4.9, 270),
        d("side_table_01", 6.3, 5.5),
        d("vintage_oil_lamp", 6.3, 5.5, 0, SIDE),
        d("Ottoman_01", 5.0, 4.8),
    ], rugs=[(4.2, 3.3, 2.4, 1.8)]),
    # Library: reading corner with a cold lamp; one book left open on the table.
    "biblioteca": dict(piso=None, pared=None, deco=[
        d("wooden_bookshelf_worn", 4.4, 0.45),
        d("wooden_bookshelf_worn", 6.4, 0.45),
        d("wooden_bookshelf_worn", 7.55, 2.6, 270),
        d("hanging_picture_frame_01", 3.28, WALL_ART, 0, 1.2),
        d("dining_chair_02", 5.5, 3.75, 180),
        d("standing_picture_frame_01", 5.1, 2.85, 20, TABLE),
        d("book_encyclopedia_set_01", 5.8, 2.9, 10, TABLE),
        d("ArmChair_01", 1.4, 4.5, 90),
        d("side_table_tall_01", 1.4, 3.75),
        d("vintage_oil_lamp", 1.4, 3.75, 0, SIDE_TALL),
        d("Ottoman_01", 2.6, 4.5),
        d("chess_set", 2.6, 4.5, 12, 0.62),
    ], rugs=[(4.6, 3.3, 3.0, 2.0)]),
    # Attic: the owner's old life in boxes; a bust staring at the door.
    "atico": dict(piso="weathered_brown_planks", pared="weathered_brown_planks", deco=[
        d("old_bed_frame", 1.0, 1.4),
        d("vintage_suitcase", 3.0, 0.42),
        d("ornate_mirror_01", 4.3, WALL_ART, 0, 0.55),
        d("spinning_wheel_01", 2.6, 3.4, 90),
        d("treasure_chest", 7.2, 2.4, 270),
        d("Lantern_01", 7.2, 2.2, 0, 0.62),
        d("wooden_crate_01", 7.3, 4.8),
        d("wooden_crate_02", 6.2, 5.3, 90),
        d("painted_wooden_chair_02", 1.8, 4.6, 90),
        d("marble_bust_01", 0.6, 4.9, 90),
        d("wicker_basket_01", 3.6, 1.4, 25, None, False),
        d("mousetrap", 5.0, 2.0, 40, None, False),
    ], rugs=[]),
    # Dining room: dinner for eight that nobody finished; one chair pushed back in a hurry.
    "comedor": dict(piso=None, pared=None, deco=[
        d("wooden_table_02", 4.66, 3.0),
        d("dining_chair_02", 3.0, 2.3, 0),
        d("dining_chair_02", 4.1, 2.3, 0),
        d("dining_chair_02", 5.1, 2.3, 0),
        d("dining_chair_02", 3.0, 3.7, 180),
        d("dining_chair_02", 4.1, 3.7, 180),
        d("dining_chair_02", 5.2, 4.15, 180),
        d("dining_chair_02", 2.3, 3.0, 90),
        d("brass_candleholders", 4.1, 3.0, 0, TABLE),
        d("tea_set_01", 3.3, 3.0, 0, TABLE),
        d("brass_goblets", 4.9, 3.05, 0, TABLE),
        d("carved_wooden_plate", 3.0, 2.75, 0, TABLE),
        d("carved_wooden_plate", 5.1, 2.75, 0, TABLE),
        d("carved_wooden_plate", 4.1, 3.25, 0, TABLE),
        d("painted_wooden_cabinet", 2.0, 0.45),
        d("vintage_grandfather_clock_01", 6.5, 0.35),
        d("fancy_picture_frame_01", 4.2, WALL_ART, 0, 1.5),
        d("wine_bottles_01", 0.5, 4.5, 90, COMMODE),
    ], rugs=[(4.07, 3.0, 3.6, 2.4)]),
    # Hall: where the last candle burns; mirror, clock and a bust welcome the guests.
    "vestibulo": dict(piso="marble_01", pared=None, deco=[
        d("ClassicConsole_01", 1.8, 0.45),
        d("antique_ceramic_vase_01", 1.35, 0.45, 0, CONSOLE),
        d("wooden_candlestick", 2.3, 0.45, 0, CONSOLE),
        d("ornate_mirror_01", 1.8, WALL_ART, 0, 1.3),
        d("vintage_grandfather_clock_01", 6.6, 0.35),
        d("hanging_picture_frame_03", 5.6, WALL_ART, 0, 1.4),
        d("side_table_tall_01", 7.4, 1.3),
        d("marble_bust_01", 7.4, 1.3, 200, SIDE_TALL),
        d("side_table_01", 2.7, 5.5),
        d("vintage_oil_lamp", 2.7, 5.5, 0, SIDE),
        d("throw_pillows_01", 4.0, 5.25, 180, 0.42),
        d("painted_wooden_bench", 0.4, 4.9, 90),
    ], rugs=[(4.0, 3.0, 3.0, 2.0)]),
    # Stair hall: family portraits climbing up, a hunting trophy, luggage never unpacked.
    "escalera": dict(piso=None, pared=None, deco=[
        d("stairs_01", 7.2, 3.4),
        d("hanging_picture_frame_01", 1.5, WALL_ART, 0, 1.4),
        d("hanging_picture_frame_02", 5.6, WALL_ART, 0, 1.6),
        d("horse_head", 2.6, 0.2, 0, 1.6),
        d("painted_wooden_bench", 1.2, 5.55, 180),
        d("vintage_suitcase", 4.2, 5.7, 180),
        d("Lantern_01", 5.6, 5.6, 0, None, False),
        d("wicker_basket_01", 0.5, 4.6, 10, None, False),
    ], rugs=[(3.4, 3.4, 4.0, 1.2)]),
    # Kitchen: half-chopped onions, a pot ready on the floor, the stove still warm.
    "cocina": dict(piso="floor_pattern_01", pared="painted_plaster_wall", deco=[
        d("scandinavian_masonry_heater", 0.8, 0.85),
        d("WoodenTable_03", 4.0, 3.2),
        d("wooden_stool_01", 3.4, 3.85),
        d("wooden_stool_01", 4.6, 2.55),
        d("wooden_cutting_board", 3.7, 3.2, 10, 0.83),
        d("yellow_onion", 3.9, 3.12, 0, 0.83),
        d("yellow_onion", 3.97, 3.27, 0, 0.83),
        d("yellow_onion", 4.07, 3.15, 0, 0.83),
        d("jug_01", 4.5, 3.1, 0, 0.83),
        d("wooden_bowl_01", 4.25, 3.3, 0, 0.83),
        d("brass_pan_01", 3.3, 3.1, 70, 0.83),
        d("painted_wooden_shelves", 5.7, 0.3),
        d("painted_wooden_shelves", 6.3, 0.3),
        d("brass_pot_01", 1.8, 0.5, 0, None, False),
        d("pot_enamel_01", 2.15, 0.45, 0, None, False),
        d("wine_barrel_01", 7.3, 5.3),
        d("wooden_bucket_02", 6.2, 5.4),
        d("wicker_basket_01", 0.6, 4.2, 30, None, False),
    ], rugs=[]),
    # Cellar: barrels, crates and the rusted tools of whoever dug down here.
    "sotano": dict(piso="monastery_stone_floor", pared="red_brick", deco=[
        d("wine_barrel_01", 1.0, 0.6),
        d("wine_barrel_01", 1.9, 0.6),
        d("wine_barrel_01", 2.8, 0.6),
        d("wine_barrel_01", 7.4, 0.6),
        d("vintage_cabinet_01", 5.5, 0.45),
        d("wine_bottles_01", 3.9, 0.4, 0, None, False),
        d("wooden_crate_01", 7.4, 2.2, 90),
        d("Lantern_01", 7.4, 2.2, 0, 0.35),
        d("wooden_crate_02", 7.3, 3.5),
        d("rusted_spade_01", 0.3, 5.5, 20, None, False),
        d("can_rusted", 3.0, 5.2, 0, None, False),
        d("mousetrap", 2.0, 4.0, 70, None, False),
        d("wooden_bucket_02", 4.4, 5.4),
    ], rugs=[]),
}

used = set()
for zone in scen["zonas"]:
    spec = rooms[zone["id"]]
    for key in ("piso", "pared"):
        zone.pop(key, None)
        if spec[key]:
            zone[key] = spec[key]
    zone["decoracion"] = spec["deco"]
    zone["alfombras"] = [{"x": x, "z": z, "ancho": w, "fondo": f, "textura": "dirty_carpet"} for x, z, w, f in spec["rugs"]]
    used |= {p["modelo"] for p in spec["deco"]}

by_lower = {k.lower(): k for k in dims}
for m in sorted(used):
    if m in scen["modelos"]:
        continue
    src = by_lower[m]
    w, dep, _ = dims[src]
    scen["modelos"][m] = {"archivo": src + ".glb", "ancho": round(w, 2), "fondo": round(dep, 2)}

# One line per room/piece keeps diffs readable.
txt = json.dumps(scen, ensure_ascii=False, indent=2)
open(scen_path, "w", encoding="utf-8").write(txt + "\n")
print("models", len(scen["modelos"]), "decor", sum(len(z["decoracion"]) for z in scen["zonas"]))
