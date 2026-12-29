"""The Quality Assurance employee on the shared employee runtime."""

from shaleyeah_employee.agent import RoleRuntime

from app.agent import QUALITY_ASSURANCE


class QualityAssuranceRuntime(RoleRuntime):
    role = QUALITY_ASSURANCE
