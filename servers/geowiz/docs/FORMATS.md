# Formats and public data for the Geologist

What files the Geologist can use, where public geological data is, and how to get it into Geowiz.
Decided in [#852](https://github.com/ryemyster/ShaleYeah/issues/852). The maintainer approves this
table with the pull request.

## Formats

**Analyzed** means that Geowiz measures something. **Described** means that `review_dataset` reports
what a file holds: layers, fields, declared units, gaps, ranges, reference system, extent and a few
sample rows. It never interprets, converts or joins anything.

| Format | Defined by | Status | Read with (licence) | Tested against |
| --- | --- | --- | --- | --- |
| LAS 1.2 and 2.0, wrapped or not | Canadian Well Logging Society | **Analyzed** | Our own parser | `lasio`, on [public samples](../tests/reference/) |
| GeoJSON | IETF RFC 7946 | **Described** | Our own reader | GDAL |
| GeoPackage | OGC 12-128 | **Described** | SQLite, built into Node.js | GDAL |
| Shapefile, zipped | Esri, published 1998 description | **Described** | Our own reader | GDAL |
| KML and KMZ | OGC 12-007r2 | **Described** | `saxes` 6.0.0 (ISC) | GDAL |
| Text tables: comma, tab, bar or semicolon, plain or zipped | None. Agencies publish them this way | **Described** | `csv-parse` 7.0.3 (MIT) | Python's `csv`, and real agency files |
| Excel `.xlsx` | ECMA-376 | **Described**; formulas are not run | `saxes` 6.0.0 (ISC) | openpyxl |
| Access `.mdb` and `.accdb` | Microsoft, no open standard | **Described**; password-protected files are refused | `mdb-reader` 3.2.2 (MIT) | Jackcess |
| Atom and RSS 2.0, with GeoRSS | IETF RFC 4287; RSS Advisory Board; GeoRSS (OGC 17-002r1) | **Described** | `saxes` 6.0.0 (ISC) | GDAL, and real USGS feeds |
| DLIS | API RP 66, version 1 | **Described** | Our own reader | `dlisio`, also on a real North Sea log |
| WITSML logs 1.4 | Energistics | **Described** | `saxes` 6.0.0 (ISC) | A sample written by hand; no independent tool |
| SEG-Y, revisions 0 to 2, big-endian | SEG | **Described**; the recorded samples are counted only | Our own reader | `segyio`, also on real surveys |
| LAS 3.0 | Canadian Well Logging Society | Not adopted for now: none of the Kansas logs below uses it | – | – |
| LIS 79 | Schlumberger | Not adopted for now: a tape format older than DLIS, which comes first | – | – |
| Fixed-width ASCII and EBCDIC | Each agency's own manual | Not adopted: every file needs its own layout. Convert it to a text table first | – | – |
| Esri File Geodatabase | Esri, not published | Not adopted. Export a GeoPackage instead | – | – |
| GeoTIFF and other rasters | OGC 19-008r4 | Not adopted: pictures and grids need their own review tool | – | – |
| GML and GeoSciML | OGC | Not adopted: no source below needs it | – | – |
| PDF and Word | ISO 32000; ECMA-376 | Not adopted: reading text out of a report is a different job, with its own errors | – | – |
| ARIES | Halliburton, proprietary | Not adopted: economics data, and no open description. Export text tables | – | – |

A format that is not adopted gets `unsupported_capability`, never a guess and never demo data.
Every reader is owned by the maintainers of `connectors`. The tools removed in #813 stay removed.

### How many real logs work

On 22 December 2026 we tried the logs that the Kansas Geological Survey publishes for 2001 to 2005,
and the first 63 of 2022. 1,493 of 1,498 and 63 of 63 are accepted. The five that are refused have a
repeated curve, a broken number, or a depth that does not follow the declared step. Accepted means
that the file is read as it is written. It does not mean that the measurements are right.

### Limits

- A file can be 16 MB, and can unpack to 128 MB. Statewide files are often larger; see
  [cut a large file](#cut-a-large-file).
- A shapefile must be one zip archive with the `.shp`, `.dbf` and, if there is one, `.prj` files.
- Tables need one header row. Merged titles above it are refused.
- Everything that is in the file and was not read is listed in `notRead`: map tiles, linked tables
  and files, other files in an archive.
- KML and GeoJSON positions are longitude and latitude on WGS 84, as their standards say. For
  every other map the reference system is what the file states. If it states none, it is reported
  as unknown.
- DLIS states no value for missing samples. A lowest value such as -999.25 is usually a gap.
- A SEG-Y file names its reference system only in free text, so it is reported as unknown and the
  text is shown.
- DLIS, WITSML and SEG-Y state their own units, and yours cannot replace them. For the other formats,
  units come from you, in the source's `units`, because these formats rarely state them. Name a
  field as `layer.field`, or `field` if every layer means the same.

## Public sources

Read on the publisher's own page on 22 December 2026, unless the last column says otherwise. Pages
and terms change: read them yourself, and write them into the source's usage policy and licence
notes. Public does not mean verified, and a private data room has its own contract.

| Source | What it has | How it is published | Terms, as the page states them |
| --- | --- | --- | --- |
| [Kansas Geological Survey](https://www.kgs.ku.edu/PRS/petroDB.html) | Wells, formation tops, well logs | Wells as CSV, KML, shapefile, GeoJSON, updated nightly. Tops as zipped text. Logs as LAS | None found. Its production page says that it does not certify completeness or accuracy |
| [Oklahoma Corporation Commission](https://oklahoma.gov/occ/divisions/oil-gas/oil-gas-data.html) | Wells, incidents, orphaned wells | CSV and shapefile nightly, Excel weekly | None found on that page |
| [Texas Railroad Commission](https://www.rrc.texas.gov/resource-center/research/data-sets-available-for-download/) | Wellbores, permits, production | Mostly fixed-width ASCII or EBCDIC, with a manual for each. Nightly to monthly | Free of charge. Converting the files is up to the user |
| [BSEE Data Center](https://www.data.bsee.gov/Main/RawData.aspx) | US offshore wells, surveys, paleontology, reserves | Zipped, quoted text tables | A working database that may contain errors; not a legal document |
| [USGS State Geologic Map Compilation](https://doi.org/10.5066/P1A3DQZK) | Geologic maps of 48 states in one map | The 2026 release uses the USGS map schema, GeMS; its file types were not listed on the page. The [earlier release](https://www.sciencebase.gov/catalog/item/5888bf4fe4b05ccb964bab9d) has tables as CSV (1.5 MB), shapefiles (634 MB) and a File Geodatabase | [US public domain](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits), except third-party material |
| [USGS earthquakes](https://earthquake.usgs.gov/earthquakes/feed/) | Recent earthquakes | Atom and GeoJSON feeds | Same |
| [USGS publications](https://pubs.usgs.gov/) | New reports | RSS feed | Same |
| [Macrostrat](https://macrostrat.org/api/v2) | Rock columns, units and ages for North America and beyond | CSV, and GeoJSON if you ask for `format=geojson_bare` | CC BY 4.0 |
| [Norwegian Offshore Directorate](https://factpages.sodir.no/) | Norwegian wells, stratigraphy, fields | Tables from its FactPages | Norwegian Licence for Open Government Data, except third-party material |
| [EPSG Dataset](https://epsg.org/) | What each reference system code means | Web pages and downloads | Free, with IOGP's own terms; not for resale |
| [Alaska Oil and Gas Conservation Commission](https://www.commerce.alaska.gov/web/aogcc/Data.aspx) | Wells and production | Microsoft Access, updated daily | **Not confirmed.** The page refuses automated reading; this comes from a search summary |
| [USGS marine seismic archive (NAMSS)](https://walrus.wr.usgs.gov/namss/) | Offshore seismic surveys | SEG-Y | **Not confirmed.** From a search summary |

No state agency was found that publishes permits as an RSS or Atom feed. They publish files, so
check those files again when you need them.

## Get one file into Geowiz

1. Read the publisher's terms, and decide whether your use is allowed.
2. Download the file. Keep the original.
3. If it is too large, [cut it](#cut-a-large-file) to your area.
4. Put it in your private source folder, or in your data room. Do not point Geowiz at a public
   address that changes every night: a source is pinned to one exact version by its hash.
5. Add it to your private `sources.json`, configuration version 0.2.0. Set `format` to the name
   below, the publisher's date as `asOf`, and the units that you know. See
   [data sources](DATA_SOURCES.md).
6. Ask the Geologist what the file holds.

| File | `format` |
| --- | --- |
| Text table | `delimited` |
| Excel, Access | `xlsx`, `access` |
| GeoJSON, zipped shapefile, GeoPackage, KML or KMZ | `geojson`, `shapefile`, `geopackage`, `kml` |
| Atom or RSS, saved as a file | `feed` |
| Well logs | `las`, `dlis`, `witsml` |
| SEG-Y | `segy` |

A feed tells you that something is new. It is saved and pinned like any other file, and its entries
are not evidence about rock. `feed` sources may be at most one year old; the others may be older, if
you set `maxAgeSeconds`.

### Cut a large file

[GDAL](https://gdal.org/) is a free tool that reads almost every map format. This keeps the wells in
one box, given as west, south, east, north, and writes a GeoPackage:

```sh
ogr2ogr -spat -98.0 35.0 -97.5 35.5 my-area.gpkg /vsizip/RBDMS_WELLS.zip
```

Record in the source's `accessNotes` where the original came from, its date and how you cut it.
On 22 December 2026 this box cut Oklahoma's nightly file from 457,816 wells to 6,056, in 2.2 MB, and
our reader described it in under a second. We made that cut with GDAL's Python library, not with this
command.
