# Build from the independent extraction bundle with qualified image digests.
ARG PYTHON_IMAGE=python:3.12-slim-bookworm
FROM ${PYTHON_IMAGE} AS build
WORKDIR /build
COPY requirements-employee.txt ./requirements.txt
COPY wheels/ ./wheels/
RUN python -m venv /opt/drilling/employee/.venv \
    && /opt/drilling/employee/.venv/bin/pip install --no-cache-dir --require-hashes -r requirements.txt \
    && /opt/drilling/employee/.venv/bin/pip install --no-cache-dir --no-deps wheels/*.whl \
    && /opt/drilling/employee/.venv/bin/pip check

FROM ${PYTHON_IMAGE} AS runtime
COPY --from=build /opt/drilling/employee/.venv /opt/drilling/employee/.venv
ENV PATH="/opt/drilling/employee/.venv/bin:$PATH" PYTHONDONTWRITEBYTECODE=1
WORKDIR /opt/drilling
USER 10001:10001
# Without the settings that the README lists, it says which are missing and stops.
CMD ["python", "-I", "-m", "app.service"]
