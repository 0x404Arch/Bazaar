from urllib.parse import urlsplit

from django.conf import settings
from rest_framework.permissions import SAFE_METHODS, BasePermission


class SameOrigin(BasePermission):
    """Reject cross-site writes. Safe methods and missing Origin pass.

    ALLOWED_HOSTS must list explicit hostnames: leading-dot wildcards and `*`
    are not expanded by this check.
    """

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        origin = request.META.get("HTTP_ORIGIN")
        if origin is None:
            return True
        try:
            hostname = urlsplit(origin).hostname
        except ValueError:
            return False
        return bool(hostname) and hostname in settings.ALLOWED_HOSTS


class IsSeller(BasePermission):
    """Only authenticated users the admin has flagged as sellers."""

    def has_permission(self, request, view):
        return request.user.is_authenticated and request.user.is_seller


class IsSellerOrReadOnly(BasePermission):
    """Anyone may read. Only the owning seller may write."""

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return request.user.is_authenticated and request.user.is_seller

    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS:
            return True
        return request.user.is_authenticated and obj.seller_id == request.user.id
