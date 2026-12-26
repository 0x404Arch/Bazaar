from decimal import Decimal, InvalidOperation

from django.db.models import Count
from drf_spectacular.utils import extend_schema
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.filters import OrderingFilter, SearchFilter
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from accounts.permissions import (
    CanManageProducts,
    IsSellerOrReadOnly,
    SameOrigin,
    acting_seller,
)

from .models import LOW_STOCK_THRESHOLD, Category, Product
from .serializers import (
    CategorySerializer,
    ProductSerializer,
    StockUpdateSerializer,
)
from .services import set_product_stock


class CategoryViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Category.objects.annotate(product_count=Count("products")).order_by("id")
    serializer_class = CategorySerializer
    permission_classes = (AllowAny,)


class ProductViewSet(viewsets.ModelViewSet):
    serializer_class = ProductSerializer
    permission_classes = (IsSellerOrReadOnly, SameOrigin)
    filter_backends = (SearchFilter, OrderingFilter)
    search_fields = ("name", "description")
    ordering_fields = ("price", "name", "created_at", "stock")

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Product.objects.none()
        queryset = Product.objects.select_related("seller", "category")
        if self.action == "mine":
            seller = acting_seller(self.request.user, "manage_products")
            queryset = (
                queryset.filter(seller=seller)
                if seller is not None
                else queryset.none()
            )
        if self.action in ("list", "mine"):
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

        if params.get("low_stock", "").lower() in ("true", "1"):
            queryset = queryset.filter(stock__lte=LOW_STOCK_THRESHOLD)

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
        serializer.save(seller=acting_seller(self.request.user, "manage_products"))

    @extend_schema(responses=ProductSerializer(many=True))
    @action(detail=False, methods=["get"], permission_classes=[CanManageProducts])
    def mine(self, request):
        return self.list(request)

    @extend_schema(request=StockUpdateSerializer, responses=ProductSerializer)
    @action(
        detail=True,
        methods=["post"],
        permission_classes=[CanManageProducts, SameOrigin],
    )
    def stock(self, request, pk=None):
        serializer = StockUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        seller = acting_seller(request.user, "manage_products")
        product = set_product_stock(
            seller_id=seller.id,
            product_id=pk,
            stock=serializer.validated_data["stock"],
        )
        return Response(ProductSerializer(product).data)
