"""Write the DLIS and SEG-Y test files, and what dlisio and segyio read back.

dlisio and segyio are LGPL. They only check our results here; nothing we ship depends on them. All
names and values are invented. The files are committed; this runs only to change them:

    uv run --no-project --with dliswriter==1.3.0 --with dlisio==1.0.5 --with segyio==1.9.16 make-log-fixtures.py
"""

import json
import shutil
import warnings
from datetime import datetime
from pathlib import Path

import numpy
import segyio
from dlisio import dlis
from dliswriter import DLISFile

HERE = Path(__file__).parent
GEOWIZ = HERE.parents[3] / "servers/geowiz/tests/sample-files/geology"
ROWS = 40


def write_log(target):
    log = DLISFile()
    file = log.add_logical_file()
    file.add_origin("TEST", well_name="Test Well 1", field_name="Test Field", company="Example, Inc",
                    creation_time=datetime(2001, 2, 3, 4, 5, 6), file_set_number=1)
    depth = 1000 + numpy.arange(ROWS) * 0.5
    gamma = (60 + 20 * numpy.sin(depth)).astype(numpy.float32)
    gamma[3] = -999.25
    file.add_frame(
        "MAIN",
        channels=(
            file.add_channel("DEPT", data=depth, units="m"),
            file.add_channel("GR", data=gamma, units="gAPI"),
            file.add_channel("TOOL_STATUS", data=numpy.arange(ROWS, dtype=numpy.int32)),
            file.add_channel("IMAGE", data=numpy.arange(ROWS * 8, dtype=numpy.float32).reshape(ROWS, 8), units="ohm.m"),
        ),
        index_type="BOREHOLE-DEPTH",
        spacing=0.5,
    )
    file.add_frame(
        "SLOW",
        channels=(
            file.add_channel("TIME", data=numpy.arange(5, dtype=numpy.float64), units="s"),
            file.add_channel("TEMP", data=numpy.linspace(20, 24, 5, dtype=numpy.float32), units="degC"),
        ),
        index_type="NON-STANDARD",
    )
    log.write(target)


def read_log(target):
    found = {}
    with dlis.load(str(target)) as files:
        for file in files:
            origin = file.origins[0]
            for frame in file.frames:
                curves = frame.curves()
                found[frame.name] = {
                    "well": origin.well_name,
                    "company": origin.company,
                    "indexType": frame.index_type,
                    "rows": len(curves),
                    "channels": [
                        {
                            "name": channel.name,
                            "unit": channel.units,
                            "size": int(numpy.prod(channel.dimension)),
                            "numbers": [float(edge) for edge in (values.min(), values.max(), values.astype(float).mean())]
                            if (values := curves[channel.name]).ndim == 1
                            else None,
                        }
                        for channel in frame.channels
                    ],
                }
    return found


def write_survey(target, sample_format):
    spec = segyio.spec()
    spec.sorting, spec.format = 2, sample_format
    spec.samples = numpy.arange(25) * 4.0
    spec.ilines, spec.xlines = numpy.arange(101, 104), numpy.arange(201, 206)
    with segyio.create(str(target), spec) as survey:
        survey.text[0] = segyio.tools.create_text_header({1: "INVENTED SURVEY FOR TESTS", 2: "COORDINATES: TEST GRID ZONE 13N, METRES"})
        survey.bin.update({segyio.BinField.MeasurementSystem: 1, segyio.BinField.Interval: 4000})
        for trace, (inline, crossline) in enumerate((i, x) for i in spec.ilines for x in spec.xlines):
            survey.header[trace] = {
                segyio.TraceField.INLINE_3D: int(inline),
                segyio.TraceField.CROSSLINE_3D: int(crossline),
                segyio.TraceField.CDP: trace + 1,
                segyio.TraceField.CDP_X: 50000000 + trace * 2500,
                segyio.TraceField.CDP_Y: 464980000 + int(inline) * 100,
                segyio.TraceField.SourceGroupScalar: -100,
                segyio.TraceField.CoordinateUnits: 1,
                segyio.TraceField.TRACE_SAMPLE_COUNT: 25,
                segyio.TraceField.TRACE_SAMPLE_INTERVAL: 4000,
            }
            survey.trace[trace] = numpy.sin(numpy.arange(25) + trace).astype(numpy.float32)


def read_survey(target):
    with segyio.open(str(target), ignore_geometry=True) as survey:
        header = {name: survey.attributes(getattr(segyio.TraceField, name))[:] for name in ("CDP_X", "CDP_Y", "INLINE_3D", "CROSSLINE_3D")}
        return {
            "traces": survey.tracecount,
            "samples": len(survey.samples),
            "interval": int(survey.bin[segyio.BinField.Interval]),
            "format": int(survey.bin[segyio.BinField.Format]),
            "extent": [float(edge) / 100 for edge in (header["CDP_X"].min(), header["CDP_Y"].min(), header["CDP_X"].max(), header["CDP_Y"].max())],
            "inlines": [int(header["INLINE_3D"].min()), int(header["INLINE_3D"].max())],
            "crosslines": [int(header["CROSSLINE_3D"].min()), int(header["CROSSLINE_3D"].max())],
            "text": segyio.tools.wrap(survey.text[0])[:60],
        }


if __name__ == "__main__":
    warnings.simplefilter("ignore")
    write_log(HERE / "log.dlis")
    write_survey(HERE / "survey.segy", 1)
    write_survey(HERE / "survey-ieee.segy", 5)
    found = {
        "log.dlis": read_log(HERE / "log.dlis"),
        "survey.segy": read_survey(HERE / "survey.segy"),
        "survey-ieee.segy": read_survey(HERE / "survey-ieee.segy"),
    }
    (HERE / "expected-logs.json").write_text(json.dumps(found, indent="\t", allow_nan=False) + "\n")
    for name in ("log.dlis", "survey.segy", "log-1411.witsml.xml"):
        if (HERE / name).exists():
            shutil.copyfile(HERE / name, GEOWIZ / name)
