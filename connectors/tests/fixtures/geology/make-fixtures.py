"""Write the geology test files with GDAL and openpyxl, and what those tools read back.

The readers in src/geology must agree with `expected.json`, so they are never tested only against
themselves. All names and values are invented. The files are committed; this runs only to change them:

    uv run --no-project --with geopandas==1.2.1 --with pyogrio --with openpyxl==3.1.5 make-fixtures.py
"""

import csv
import io
import json
import shutil
import sys
import zipfile
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory

import geopandas
import openpyxl
import pandas
import pyogrio
from shapely.geometry import MultiPolygon, Point, box

# GeoPackage records when a layer was changed. A fixed date keeps the file the same.
pyogrio.set_gdal_config_options({"OGR_CURRENT_DATE": "2026-01-01T00:00:00.000Z"})
HERE = Path(__file__).parent
# Geowiz is tested on its own, so it has its own copies.
GEOWIZ = HERE.parents[3] / "servers/geowiz/tests/sample-files/geology"
STAMP = (2026, 1, 1, 0, 0, 0)

wells = geopandas.GeoDataFrame(
    {
        "well_id": ["00101", "00102", "00103", "00104"],
        "depth_m": [2100.5, 1875.0, None, 2410.25],
        "logs": [3, 0, 2, 5],
        "spud": pandas.to_datetime(["1974-05-02", "1988-11-30", "2003-07-14", None]),
        "operator": ["Müller Test Co", "Example, Inc", "Example, Inc", None],
    },
    geometry=[Point(500100, 4649800), Point(501250.5, 4650900), Point(499000, 4648000), None],
    crs="EPSG:32613",
)
units = geopandas.GeoDataFrame(
    {"unit_name": ["Test Sandstone", "Test Shale"], "thick_m": [42.0, 118.5]},
    geometry=[
        box(498000, 4647000, 500000, 4649000),
        MultiPolygon([box(500000, 4649000, 501000, 4650000), box(502000, 4651000, 503000, 4652000)]),
    ],
    crs="EPSG:32613",
)
remarks = pandas.DataFrame({"well_id": ["00101", "00103"], "remark": ["cored", "sidetracked"]})


def archive(target, files):
    """A zip archive with fixed times, so that the same input gives the same bytes."""
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as out:
        for name, content in files:
            out.writestr(zipfile.ZipInfo(name, STAMP), content, zipfile.ZIP_DEFLATED)


def summary(path, layer, written):
    """What GDAL reads back from one layer, without the columns that it adds to every KML file."""
    info = pyogrio.read_info(path, layer=layer, force_total_bounds=True)
    frame = pyogrio.read_dataframe(path, layer=layer)
    fields = [name for name in info["fields"] if name in written]
    shapes = frame.geometry if isinstance(frame, geopandas.GeoDataFrame) else None
    numbers = {
        name: [frame[name].min(), frame[name].max(), frame[name].mean()]
        for name in fields
        if frame[name].dtype.kind in "if" and frame[name].notna().any()
    }
    return {
        "rows": info["features"],
        "fields": fields,
        "crs": info["crs"],
        "extent": None if shapes is None else [float(edge) for edge in shapes.total_bounds],
        "shapes": None if shapes is None else shapes.geom_type.value_counts().to_dict(),
        "missing": {name: int(frame[name].isna().sum()) for name in fields},
        "numbers": {name: [float(value) for value in values] for name, values in numbers.items()},
    }


def maps(work):
    expected = {}
    package = HERE / "field.gpkg"
    package.unlink(missing_ok=True)
    pyogrio.write_dataframe(wells, package, layer="wells", driver="GPKG")
    pyogrio.write_dataframe(units, package, layer="units", driver="GPKG", append=True, promote_to_multi=True)
    pyogrio.write_dataframe(remarks, package, layer="remarks", driver="GPKG", append=True)
    expected["field.gpkg"] = {
        name: summary(package, name, frame) for name, frame in (("wells", wells), ("units", units), ("remarks", remarks))
    }

    members = []
    expected["field-shapefiles.zip"] = {}
    for name, frame in (("wells", wells), ("units", units)):
        pyogrio.write_dataframe(frame, work / f"{name}.shp", driver="ESRI Shapefile", encoding="UTF-8")
        expected["field-shapefiles.zip"][name] = summary(work / f"{name}.shp", name, frame)
        members += [(f"field/{file.name}", file.read_bytes()) for file in sorted(work.glob(f"{name}.*"))]
    archive(HERE / "field-shapefiles.zip", [*members, ("field/readme.md", b"Invented test data\n")])

    degrees = wells.to_crs("OGC:CRS84")
    for name, driver, options in (
        ("wells.geojson", "GeoJSON", {"RFC7946": "YES"}),
        ("wells.kml", "KML", {}),
        ("wells-feed.rss", "GeoRSS", {"USE_EXTENSIONS": "YES"}),
    ):
        target = HERE / name
        target.unlink(missing_ok=True)
        frame = degrees if name != "wells-feed.rss" else degrees.dropna(subset=["geometry"])[["geometry"]]
        pyogrio.write_dataframe(frame, target, layer="wells", driver=driver, **options)
        expected[name] = {"wells": summary(target, 0, frame)}
    archive(HERE / "wells.kmz", [("doc.kml", (HERE / "wells.kml").read_bytes()), ("files/icon.png", b"not read")])
    return expected


def tables():
    book = openpyxl.Workbook()
    sheet = book.active
    sheet.title = "Core analysis"
    sheet.append(["Sample", "Depth", "Porosity", "Taken", "Approved", "Total"])
    sheet.append(["S-1", 1501.5, 0.182, date(1974, 5, 2), True, "=B2*2"])
    sheet.append(["S-2", 1502, None, date(1974, 5, 3), False, "=B3*2"])
    book.create_sheet("Empty")
    tops = book.create_sheet("Tops")
    tops.append(["Formation", "Top"])
    tops.append(["Test Sandstone", 1490])
    raw = io.BytesIO()
    book.save(raw)
    with zipfile.ZipFile(raw) as saved:
        # openpyxl writes the current time into this part, which nothing needs.
        names = [name for name in saved.namelist() if name != "docProps/core.xml"]
        archive(HERE / "core.xlsx", [(name, saved.read(name)) for name in names])

    def quoted(rows, **options):
        text = io.StringIO()
        csv.writer(text, **options).writerows(rows)
        return text.getvalue()

    names = [["MMS_COMPANY_NUM", "BUS_ASC_NAME"], ["00002", "Example, Inc"], ["00017", "Müller"], ["12345", "Test"]]
    company = quoted(names, quoting=csv.QUOTE_ALL)
    bores = quoted([["API", "TD"], ["0420133", "9120"], ["0420134", ""]], delimiter="|")
    files = [("company.txt", company.encode("cp1252")), ("bores.txt", bores.encode()), ("notes.pdf", b"%PDF")]
    archive(HERE / "agency-tables.zip", files)


if __name__ == "__main__":
    with TemporaryDirectory() as directory:
        found = maps(Path(directory))
    tables()
    found["written with"] = {"GDAL": ".".join(map(str, pyogrio.__gdal_version__)), "openpyxl": openpyxl.__version__}
    (HERE / "expected.json").write_text(json.dumps(found, allow_nan=False, indent="\t", ensure_ascii=False) + "\n")
    GEOWIZ.mkdir(exist_ok=True)
    for name in ("agency-tables.zip", "core.xlsx", "field.gpkg", "field-shapefiles.zip"):
        shutil.copyfile(HERE / name, GEOWIZ / name)
    for name in ("wells.geojson", "wells.kml", "wells.kmz", "wells-feed.rss"):
        shutil.copyfile(HERE / name, GEOWIZ / name)
    sys.stdout.write("written\n")
