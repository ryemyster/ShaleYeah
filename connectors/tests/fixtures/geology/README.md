# Geology test files

| File | Written by | Checked against |
| --- | --- | --- |
| `field.gpkg`, `field-shapefiles.zip`, `wells.geojson`, `wells.kml`, `wells.kmz`, `wells-feed.rss` | GDAL, through `make-fixtures.py` | What GDAL reads back, in `expected.json` |
| `core.xlsx` | openpyxl, through `make-fixtures.py` | The values the script wrote |
| `agency-tables.zip` | Python's `csv`, quoted the way BSEE publishes its raw tables | The values the script wrote |
| `log.dlis` | dliswriter (MIT), through `make-log-fixtures.py` | What dlisio reads back, in `expected-logs.json` |
| `survey.segy`, `survey-ieee.segy` | segyio, through `make-log-fixtures.py` | What segyio reads back, in `expected-logs.json` |
| `log-1411.witsml.xml` | By hand, from the WITSML 1.4.1.1 schema | The values in the file |
| `access-samples.zip` | Test databases from [mdb-reader 3.2.0](https://github.com/andipaetzold/mdb-reader/tree/v3.2.0/test) (MIT, licence in the archive) | [Jackcess](https://jackcess.sourceforge.io/) 5.0.4, an independent Java reader |

All geological names and values are invented. Nothing here is real well data.
