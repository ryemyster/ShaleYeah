"""Start the Drilling Engineer as a service that people can talk to: `python -m app.service`."""

from shaleyeah_employee.service.launcher import launch

from app.context_runtime import DrillingEngineerRuntime

if __name__ == "__main__":
    launch(DrillingEngineerRuntime)
