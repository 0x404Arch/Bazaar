from urllib.parse import urlsplit

from django.conf import settings
from rest_framework.permissions import SAFE_METHODS, BasePermission

from .models import VendorStaff

STAFF_PERMISSIONS = (
    VendorStaff.Permission.MANAGE_PRODUCTS.value,
    VendorStaff.Permission.MANAGE_ORDERS.value,
)


def acting_seller(user, permission):
    """Return the seller this account may act for with `permission`, else None."""
    if not user.is_authenticated:
        return None
    if user.is_seller:
        return user
    membership = VendorStaff.objects.select_related("seller").filter(user=user).first()
    if membership is None:
        return None
    seller = membership.seller
    if seller.is_seller and seller.is_active and permission in membership.permissions:
        return seller
    return None


def vendor_staff_permissions(user):
    """Permissions the account currently holds as vendor staff, in fixed order."""
    if not user.is_authenticated or user.is_seller:
        return []
    membership = VendorStaff.objects.select_related("seller").filter(user=user).first()
    if membership is None:
        return []
    seller = membership.seller
    if not (seller.is_seller and seller.is_active):
        return []
    return [
        permission
        for permission in STAFF_PERMISSIONS
        if permission in membership.permissions
    ]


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


class CanManageProducts(BasePermission):
    """Sellers and vendor staff allowed to manage the vendor's products."""

    def has_permission(self, request, view):
        return acting_seller(request.user, "manage_products") is not None


class CanManageOrders(BasePermission):
    """Sellers and vendor staff allowed to manage the vendor's orders."""

    def has_permission(self, request, view):
        return acting_seller(request.user, "manage_orders") is not None


class IsSellerOrReadOnly(BasePermission):
    """Anyone may read. Only the owning vendor or their product staff may write."""

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return acting_seller(request.user, "manage_products") is not None

    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS:
            return True
        seller = acting_seller(request.user, "manage_products")
        return seller is not None and obj.seller_id == seller.id
