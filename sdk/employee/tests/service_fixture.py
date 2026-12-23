"""A service with two tasks and two people, backed by the scripted employee."""

import copy

from employee_fixture import FixtureEmployee
from test_context import NOW
from test_restore import SOURCE, Authority, employee, opened

from shaleyeah_employee.context import ContextCatalog
from shaleyeah_employee.service.conversations import Caller, EmployeeService, ServiceError

JANE = Caller("geologist.jane")
OMAR = Caller("geologist.omar")


class FixtureHost:
    """Two tasks; each person may use only their own."""

    def __init__(self, root):
        self.root, self.employees, self.allowed = root, {}, {}
        for task, person in (("task.reporter", JANE), ("task.second", OMAR)):
            self.employees[task], self.allowed[task] = FixtureEmployee(), {person.subject_id}
        self.pending = [
            {"reviewId": "review-1", "state": "awaiting-review", "packetDigest": "a" * 64}
        ]

    async def authorize(self, caller, task_id):
        if caller.subject_id not in self.allowed.get(task_id, ()):
            raise ServiceError("access_denied")

    async def tasks(self, caller):
        names = [task for task, people in self.allowed.items() if caller.subject_id in people]
        return [{"taskId": task, "outcome": "Fixture"} for task in names]

    async def catalog(self, task_id) -> ContextCatalog:
        scope, principal, task = employee("reporter")
        scope["taskId"] = task["id"] = task_id
        source = copy.deepcopy(SOURCE)
        source.update(scope=scope, taskRevision=task["revision"], retrievedAt=NOW.isoformat())
        source["evidence"]["asOf"] = NOW.isoformat()
        catalog = await opened(self.root / task_id, Authority(scope, principal, source))
        await catalog.put_task(task)
        return catalog

    async def open(self, task_id):
        return await self.employees[task_id].open(await self.catalog(task_id))

    async def reviews(self, task_id):
        return copy.deepcopy(self.pending)


def service(root, host=None, audit=None, **options):
    events = [] if audit is None else audit

    async def record(event):
        events.append(event)

    host = host or FixtureHost(root)
    return EmployeeService(host, root / "service", audit=record, **options), host, events
