from decimal import Decimal, InvalidOperation

from django.db.models import Count
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.filters import OrderingFilter, SearchFilter
from rest_framework.permissions import AllowAny

from accounts.permissions import IsSeller, IsSellerOrReadOnly

from .models import Category, Product
from .serializers import CategorySerializer, ProductSerializer


class CategoryViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Category.objects.annotate(product_count=Count("products")).order_by("id")
    serializer_class = CategorySerializer
    permission_classes = (AllowAny,)


class ProductViewSet(viewsets.ModelViewSet):
    serializer_class = ProductSerializer
    permission_classes = (IsSellerOrReadOnly,)
    filter_backends = (SearchFilter, OrderingFilter)
    search_fields = ("name", "description")
    ordering_fields = ("price", "name", "created_at")

    def get_queryset(self):
        queryset = Product.objects.select_related("seller", "category")
        if self.action == "mine":
            return queryset.filter(seller=self.request.user)
        if self.action == "list":
            queryset = self.apply_list_filters(queryset)
        return queryset

    def apply_list_filters(self, queryset):
        """Apply the catalog sidebar filters. Bad values are ignored, not errors."""
        params = self.request.query_params

        slugs = [slug.strip() for slug in params.get("category", "").split(",")]
        slugs = [slug for slug in slugs if slug]
        if slugs:
            queryset = queryset.filter(category__slug__in=slugs)

        min_price = self.decimal_param("min_price")
        if min_price is not None:
            queryset = queryset.filter(price__gte=min_price)

        max_price = self.decimal_param("max_price")
        if max_price is not None:
            queryset = queryset.filter(price__lte=max_price)

        if params.get("in_stock", "").lower() in ("true", "1"):
            queryset = queryset.filter(stock__gt=0)

        seller = params.get("seller", "").strip()
        if seller:
            queryset = queryset.filter(seller__username=seller)

        return queryset

    def decimal_param(self, name):
        try:
            value = Decimal(self.request.query_params.get(name, ""))
        except InvalidOperation:
            return None
        if not value.is_finite():
            return None
        # Clamp to the column range so extreme exponents cannot overflow the DB.
        limit = Decimal("99999999.99")
        return max(-limit, min(limit, value))

    def perform_create(self, serializer):
        serializer.save(seller=self.request.user)

    @action(detail=False, methods=["get"], permission_classes=[IsSeller])
    def mine(self, request):
        return self.list(request)
