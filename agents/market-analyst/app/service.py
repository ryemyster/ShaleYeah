"""Start the Market Analyst as a service that people can talk to: `python -m app.service`."""

from shaleyeah_employee.service.launcher import launch

from app.context_runtime import MarketAnalystRuntime

if __name__ == "__main__":
    launch(MarketAnalystRuntime)
