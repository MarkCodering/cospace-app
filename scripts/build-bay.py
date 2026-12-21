"""Rebuild the local Bay Area map. See docs/bay.md. No network access at game time."""
import json
import math
from pathlib import Path
import shutil
import struct
import sys
from urllib.parse import urlencode
from urllib.request import urlopen

import mapbox_earcut as earcut
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
import shapely as geo
from shapely.geometry import shape

CACHE = Path(sys.argv[1])
CACHE.mkdir(parents=True, exist_ok=True)
DEST = Path(__file__).resolve().parents[1] / "src" / "scene" / "bay"
# The scene origin is an imagined house plot on Telegraph Hill. Coordinates
# on disk are local eastings and northings in metres. See projection.js.
LON, LAT = -122.4054, 37.80165
MX, MY = 88070, 110990


def fetch(name, url):
    path = CACHE / name
    if not path.exists():
        print("Fetching", name, flush=True)
        with urlopen(url, timeout=180) as source, path.open("wb") as target:
            shutil.copyfileobj(source, target)
    return path


def data(name, dataset, **query):
    url = "https://data.sf.gov/resource/" + dataset + ".json?" + urlencode(query)
    return json.loads(fetch(name + ".json", url).read_bytes())


def imagery(name, bbox, size):
    # The export service expands bounds to fit the requested aspect ratio.
    # Keep the original georeferenced imagery, without resampling it again.
    url = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export?"
    url += urlencode(dict(bbox=bbox, bboxSR=4326, imageSR=4326, size=size, format="jpg", f="json"))
    path = CACHE / (name + "-geo.jpg")
    if not path.exists():
        with urlopen(url, timeout=120) as response:
            meta = json.load(response)
        assert meta["href"].startswith("https://basemap.nationalmap.gov/")
        path = fetch(path.name, meta["href"])
    with Image.open(path) as tile:
        assert tile.format == "JPEG" and "%d,%d" % tile.size == size
    shutil.copyfile(path, DEST / (name + ".jpg"))


def meters(coords):
    return (np.asarray(coords)[:, :2] - [LON, LAT]) * [MX, MY]


def terrain(links):
    dem = fetch("DEM.tif", "https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1/"
                "TIFF/current/n38w123/USGS_1_n38w123.tif")
    # Close to the house, preserve the DEM's full detail. Use larger
    # triangles for the distant hills. Both axes share this symmetric grid.
    stops = [*range(0, 1856, 8), *range(1856, 4100, 68), *range(4100, 8500, 130),
             *range(8500, 15000, 250), *range(15000, 21700, 520)]
    axis = np.array([-s for s in stops[:0:-1]] + stops)
    east, north = np.meshgrid(axis, axis)
    lon, lat = LON + east / MX, LAT + north / MY
    with Image.open(dem) as src:
        x0, y0 = src.tag_v2[33922][3:5]
        dx, dy = src.tag_v2[33550][:2]
        raw = np.maximum(-3, np.asarray(src))
    y = map_coordinates(raw, [(y0 - lat) / dy - .5, (lon - x0) / dx - .5], order=1)
    # In San Francisco, use census blocks clipped to the shoreline rather
    # than treating every low-lying quay or pier as sea.
    blocks = data("coast", "e2st-aufe", **{"$select": "multipolygon", "$limit": 25000})
    land = geo.union_all([shape(row["multipolygon"]) for row in blocks if "multipolygon" in row])
    geo.prepare(land)
    city = geo.contains_xy(land, lon, lat)
    y = np.where(city, np.maximum(1.8, y), np.where(y < .72, -3, y))
    # Level the camber across the street. The one arc-second DEM frequently
    # puts one side of a lane much higher than the other on the hills.
    samples = []
    for _, width, _, path in links:
        route = geo.LineString(path)
        for s in np.arange(0, route.length, 3):
            point = route.interpolate(s)
            samples.append([point.x, point.y, width])
    x, z, widths = np.array(samples).T
    dist, near = cKDTree(np.c_[x, z]).query(np.c_[east.ravel(), north.ravel()])
    street = map_coordinates(y, [np.interp(z, axis, np.arange(len(axis))),
                                 np.interp(x, axis, np.arange(len(axis)))], order=1)
    weight = np.clip(1.3 - dist / (widths[near] + 7), 0, 1).reshape(y.shape)
    smooth = gaussian_filter(weight, .85)
    y = y * (1 - smooth) + gaussian_filter(street[near].reshape(y.shape) * weight, .85)
    return axis, np.rint(y * 8).astype("<i2")


def roads():
    active = data("streets", "3psu-pn9h", **{"active": "true", "$limit": 25000})
    for r in active:
        cls = int(r.get("classcode", 0))
        if not cls or "line" not in r:
            continue
        coords = meters(r["line"]["coordinates"])
        if np.min(np.linalg.norm(coords, axis=1)) > 12500:
            continue
        line = geo.LineString(coords).simplify(3)
        for start in range(0, len(line.coords) - 1, 254):
            points = line.coords[start:start + 255]
            yield bytes([cls, len(points)]) + np.rint(points).astype("<i2").tobytes()


def drive_network():
    """Street centrelines for the playable district. Widths are game estimates."""
    active = data("streets", "3psu-pn9h", **{"active": "true", "$limit": 25000})
    links = {}
    for row in sorted(active, key=lambda r: int(r["cnn"])):
        kind = int(row.get("classcode", 0))
        if (kind not in (2, 3, 4, 5) or row["layer"] != "STREETS" or
                row.get("st_type", "ST") not in ("ST", "AVE", "BLVD", "WAY")):
            continue
        points = meters(row["line"]["coordinates"])
        if np.any(points < [-1750, -1660]) or np.any(points > [1460, 1000]):
            continue
        line = geo.LineString(points).simplify(.35)
        if line.length < 1:
            continue
        name = row["streetname"].title()
        lane = row.get("oneway", "B")
        path = np.round(np.array(line.coords), 1).tolist()
        # Make both endpoints of every street meeting at a node identical.
        path[0] = np.rint(path[0]).astype(int).tolist()
        path[-1] = np.rint(path[-1]).astype(int).tolist()
        if lane == "T":
            path.reverse()
        key = tuple(sorted([tuple(path[0]), tuple(path[-1])]))
        width = {2: 9, 3: 8, 4: 6.5, 5: 5}[kind]
        if name == "The Embarcadero":
            width = 10
        elif name == "Telegraph Hill Blvd":
            width = 4.3
        elif row["cnn"] in ("8448000", "8449000"):
            width = 3.4
        if key in links:
            # Represent divided streets by one shared carriageway.
            old = links[key]
            if old[0] == name and old[3][0] == path[-1]:
                old[2] = 0
                old[1] = max(7, width)
                other = geo.LineString(old[3])
                new = geo.LineString(path[::-1])
                ratio = np.linspace(0, 1, max(2, math.ceil(new.length / 18) + 1))
                samples = [geo.get_coordinates(geo.line_interpolate_point(l, ratio, normalized=True))
                           for l in [other, new]]
                old[3][1:-1] = np.round(np.mean(samples, axis=0), 1).tolist()[1:-1]
            continue
        links[key] = [name, width, int(lane != "B"), path]
    return list(links.values())


def buildings():
    rows = data("buildings", "ynuv-fyni", **{
        "$select": "sf16_bldgid,p2010_name,gnd_mediancm,hgt_median_m,peak_1st_m,shape",
        "$where": "within_box(shape,37.815,-122.448,37.755,-122.37)", "$limit": 50000})
    # These footprints get their own model in landmarks.js.
    special = {"201006.0000687", "201006.0006230", "201006.0000548", "201006.0000058"}
    distant = []
    for row in sorted(rows, key=lambda b: b["sf16_bldgid"]):
        if row["sf16_bldgid"] in special:
            continue
        ground = float(row.get("gnd_mediancm", 0)) * .01
        h = float(row["hgt_median_m"])
        peak = float(row.get("peak_1st_m", 0)) - ground
        if h > 36 and peak > h:
            h += min(12, (peak - h) * .52)
        for poly in row["shape"]["coordinates"]:
            points = meters(poly[0])
            distance = np.linalg.norm(points.mean(axis=0))
            if distance < 65 or h < 2 or (distance > 1200 and h < 4):
                continue
            p = geo.Polygon(points).buffer(0)
            if p.area < 30 or p.geom_type != "Polygon":
                continue
            if h < 15 and distance > 1050 and p.area < 1200:
                distant.append((p, h, ground))
            else:
                yield p, h, ground, distance

    # Avoid drawing tens of thousands of shared party walls in the distance.
    # Join attached rows of houses but keep alleys and through streets open.
    polygons, heights, grounds = (np.asarray(t) for t in zip(*distant))
    tree = geo.STRtree(polygons)
    dilation = geo.buffer(polygons, 1.65, join_style="mitre", mitre_limit=1.4)
    rows = geo.union_all(dilation, grid_size=.35)
    for row in geo.get_parts(rows):
        ids = tree.query(row, predicate="intersects")
        if not len(ids):
            continue
        for block in geo.get_parts(row.buffer(-1.5, join_style="mitre")):
            if block.area < 80:
                continue
            yield block, np.median(heights[ids]), np.median(grounds[ids]), 5000


def footprint(p, height, ground, distance):
    tol = 1.05 if distance < 650 or height > 45 else (2.4 if distance < 5000 else 4.0)
    simple = geo.set_precision(p.simplify(tol), 1)
    if simple.is_empty:
        return
    if simple.geom_type == "MultiPolygon":
        simple = max(simple.geoms, key=lambda g: g.area)
    ring = geo.orient_polygons(simple).exterior.coords[:-1]
    v = np.asarray(ring, dtype="<i2")
    n = len(v)
    if n < 3 or n > 255:
        return
    top = earcut.triangulate_int32(v.astype(np.int32), np.array([n], dtype=np.uint32))
    # Lengths are explicit since collinear vertices can reduce the roof count.
    header = struct.pack("<BBHh", n, len(top) // 3, round(height * 4), round(ground * 4))
    return header + v.tobytes() + top.astype(np.uint8).tobytes()


def main():
    imagery("region", "-122.57,37.64,-122.23,37.98", "2048,2048")
    imagery("town", "-122.45,37.753,-122.37,37.82", "3072,2573")
    links = drive_network()
    axis, heights = terrain(links)
    with (DEST / "district.json").open("w") as out:
        json.dump(links, out, separators=(",", ":"))
    streets = list(roads())
    blocks = [record for b in buildings() if (record := footprint(*b))]
    with (DEST / "bay.bin").open("wb") as out:
        out.write(struct.pack("<4sIII", b"BAY1", len(axis), len(streets), len(blocks)))
        out.write(axis.astype("<i2").tobytes())
        out.write(heights.tobytes())
        out.writelines(streets)
        out.writelines(blocks)
    print(len(axis), "samples per axis,", len(streets), "street segments,", len(blocks), "masses")


if __name__ == "__main__":
    main()
