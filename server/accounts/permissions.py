from rest_framework.permissions import SAFE_METHODS, BasePermission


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
