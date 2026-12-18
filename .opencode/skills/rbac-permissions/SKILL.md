---
name: rbac-permissions
description: Use when adding or changing role checks (buyer, seller, admin) or object ownership rules in the Django backend with DRF permission classes.
---

# Role-based permissions

## Roles

Check how roles are modeled in `server/` first. If they are not decided yet, stop and ask the orchestrator instead of inventing a model.

A simple setup that fits this project:

- **Buyer:** any authenticated user.
- **Seller:** an authenticated user with a seller flag (for example `is_seller`). The admin sets it when onboarding the seller, which can be done in the Django admin.
- **Admin:** `is_staff`.

One account can be both buyer and seller, so a seller flag on the user is enough. No separate accounts or role tables are needed unless the project requires them.

## Permission classes

```python
from rest_framework.permissions import BasePermission, SAFE_METHODS


class IsSellerOrReadOnly(BasePermission):
    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return request.user.is_authenticated and request.user.is_seller

    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS:
            return True
        return obj.seller_id == request.user.id
```

For admin-only actions use DRF's built-in `IsAdminUser`, which checks `is_staff`.

## Rules

- Set `DEFAULT_PERMISSION_CLASSES` to `IsAuthenticated` in the `REST_FRAMEWORK` setting so a new endpoint is never open by accident. Make public endpoints (for example browsing products) explicit with `AllowAny`.
- `has_object_permission` only runs for detail routes that call `get_object()`. For list endpoints that must be private (a seller's inventory, a buyer's orders), filter in `get_queryset` instead.
- Never take a role, user id or seller id from the request body. Use `request.user`.
- The frontend hides buttons by role for convenience only. The server is the real check.

## Tests

For every protected endpoint, test each of these and expect the right status code:

- anonymous
- buyer who is not a seller
- seller on their own object
- seller on another seller's object
- admin