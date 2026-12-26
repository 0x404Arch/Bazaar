from django.db.models import Prefetch
from drf_spectacular.utils import extend_schema, extend_schema_view, inline_serializer
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import (
    action,
    api_view,
    authentication_classes,
    permission_classes,
)
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from accounts.permissions import (
    CanManageOrders,
    IsSeller,
    SameOrigin,
    acting_seller,
)

from .models import DeliveryFeeConfig, Order, OrderItem
from .serializers import (
    OrderCreateSerializer,
    OrderSerializer,
    SellerOrderSerializer,
    SellerOverviewSerializer,
    SellerStatusUpdateSerializer,
)
from .services import seller_overview_data, update_seller_order_status


@extend_schema_view(
    create=extend_schema(
        request=OrderCreateSerializer, responses={201: OrderSerializer}
    )
)
class OrderViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    """Buyers see only their own orders; another buyer's id is a 404."""

    permission_classes = (IsAuthenticated, SameOrigin)

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Order.objects.none()
        return Order.objects.filter(buyer=self.request.user).prefetch_related(
            Prefetch("items", queryset=OrderItem.objects.select_related("product"))
        )

    def get_serializer_class(self):
        return OrderCreateSerializer if self.action == "create" else OrderSerializer


class SellerOrderViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """Orders containing the caller's products, including a mixed-seller order."""

    permission_classes = (CanManageOrders, SameOrigin)

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Order.objects.none()
        seller = acting_seller(self.request.user, "manage_orders")
        if seller is None:
            return Order.objects.none()
        filters = {"items__seller": seller}
        status_param = self.request.query_params.get("status")
        if self.action == "list" and status_param in Order.Status.values:
            filters["items__status"] = status_param
        seller_items = OrderItem.objects.filter(seller=seller).select_related("product")
        return (
            Order.objects.filter(**filters)
            .distinct()
            .prefetch_related(
                Prefetch("items", queryset=seller_items, to_attr="seller_items")
            )
        )

    def get_serializer_class(self):
        return SellerOrderSerializer

    @extend_schema(
        request=SellerStatusUpdateSerializer, responses=SellerOrderSerializer
    )
    @action(detail=True, methods=["post"], url_path="status")
    def set_status(self, request, pk=None):
        serializer = SellerStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        order = update_seller_order_status(
            seller=acting_seller(request.user, "manage_orders"),
            order_id=pk,
            new_status=serializer.validated_data["status"],
        )
        order = self.get_queryset().get(pk=order.pk)
        return Response(SellerOrderSerializer(order).data)


@extend_schema(responses=SellerOverviewSerializer)
@api_view(["GET"])
@permission_classes([IsSeller, SameOrigin])
def seller_overview(request):
    data = seller_overview_data(request.user)
    return Response(SellerOverviewSerializer(data).data)


# No authentication on purpose: the storefront needs the fee before login, and
# an expired cookie must not turn the estimate into a 401.
@extend_schema(
    responses={
        200: inline_serializer(
            name="DeliverySettings",
            fields={
                "delivery_fee": serializers.CharField(),
                "free_delivery_above": serializers.CharField(allow_null=True),
            },
        )
    }
)
@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def delivery_settings(request):
    """The delivery fee every new checkout is priced with."""
    config = DeliveryFeeConfig.current()
    if config is None:
        return Response(
            {"detail": "Delivery settings are not configured."},
            status=status.HTTP_404_NOT_FOUND,
        )
    return Response(
        {
            "delivery_fee": f"{config.delivery_fee:.2f}",
            "free_delivery_above": (
                None
                if config.free_delivery_above is None
                else f"{config.free_delivery_above:.2f}"
            ),
        }
    )
