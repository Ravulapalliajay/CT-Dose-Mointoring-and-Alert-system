from rest_framework.permissions import BasePermission, SAFE_METHODS
from .models import User


class IsActiveAuthenticated(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.is_active
        )


class IsAdminRole(IsActiveAuthenticated):
    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role == User.Role.ADMIN


class IsAdminOrTechnician(IsActiveAuthenticated):
    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role in (
            User.Role.ADMIN,
            User.Role.TECHNICIAN,
        )


class IsDoctorOrAdmin(IsActiveAuthenticated):
    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role in (
            User.Role.ADMIN,
            User.Role.DOCTOR,
        )


class IsClinicalStaff(IsActiveAuthenticated):
    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.role in (
            User.Role.ADMIN,
            User.Role.DOCTOR,
            User.Role.TECHNICIAN,
        )


class IsAdminOrReadOnly(IsActiveAuthenticated):
    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        if request.method in SAFE_METHODS:
            return True
        return request.user.role == User.Role.ADMIN

