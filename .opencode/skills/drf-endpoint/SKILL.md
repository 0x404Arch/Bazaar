---
name: drf-endpoint
description: Use when adding or changing a REST API endpoint in the Django backend (model, migration, serializer, viewset, route, permissions and tests) with Django REST Framework.
---

# DRF endpoint

Placeholders below (`Product`, `seller`, `IsSellerOrReadOnly`) must be replaced with the real names from `server/`.

## Steps

1. **Look first.** Open an existing app in `server/` and copy its structure and naming. Check the installed Django and DRF versions.
2. **Model and migration.** Run `makemigrations` and read the generated migration before committing it.
3. **Serializer.** Use `ModelSerializer`. List fields explicitly (never `__all__`). Mark server-controlled fields read-only (owner, timestamps).
4. **ViewSet.** Use `ModelViewSet` for CRUD, or `generics` views for one or two actions. Limit `get_queryset` to what the user may see. Set the owner in `perform_create`, never from request data.
5. **Permissions.** Follow the `rbac-permissions` skill.
6. **Route.** Register the viewset on the app's existing router.
7. **Lists.** Use the project's pagination setting. Never return an unbounded list. Use `select_related` / `prefetch_related` for related fields shown in the response.
8. **Tests.** Cover each case in the list at the bottom.

## Example

```python
from rest_framework import serializers, viewsets


class ProductSerializer(serializers.ModelSerializer):
    class Meta:
        model = Product
        fields = ["id", "name", "description", "price", "stock", "seller"]
        read_only_fields = ["seller"]


class ProductViewSet(viewsets.ModelViewSet):
    serializer_class = ProductSerializer
    permission_classes = [IsSellerOrReadOnly]

    def get_queryset(self):
        return Product.objects.select_related("seller")

    def perform_create(self, serializer):
        serializer.save(seller=self.request.user)
```

```python
# urls.py
from rest_framework.routers import DefaultRouter

router = DefaultRouter()
router.register("products", ProductViewSet, basename="product")
urlpatterns = router.urls
```

## Test pattern

```python
from django.urls import reverse
from rest_framework.test import APITestCase


class ProductApiTest(APITestCase):
    def test_other_seller_cannot_edit_product(self):
        self.client.force_authenticate(other_seller)
        url = reverse("product-detail", args=[product.id])
        response = self.client.patch(url, {"price": "1.00"})
        self.assertEqual(response.status_code, 403)
```

## Cases every endpoint needs a test for

- Success with the correct role
- 401 when not logged in (if the endpoint is not public)
- 403 with the wrong role
- 403 when touching another seller's object
- 400 with invalid data

## Finish

Report the API contract (path, method, request JSON, response JSON, who may call it) so the frontend can use it.
