from shaleyeah_employee.review import EmployeeReviewSupervisor
from shaleyeah_mcp import call_tool


class ReviewSupervisor(EmployeeReviewSupervisor):
    def __init__(self, backend, *, client=call_tool):
        async def role_client(config, name, arguments):
            operation = {
                "prepare_review": "prepare_development_review",
                "get_review_status": "development_review_status",
            }.get(name, name)
            return await client(config, operation, arguments)

        super().__init__(backend, execution_tool="record_development_packet", client=role_client)
