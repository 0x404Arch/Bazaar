from django.db.models import Prefetch
from rest_framework import mixins, viewsets

from .models import Order, OrderItem
from .serializers import OrderCreateSerializer, OrderSerializer


class OrderViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    """Buyers see only their own orders; another buyer's id is a 404."""

    def get_queryset(self):
        return Order.objects.filter(buyer=self.request.user).prefetch_related(
            Prefetch("items", queryset=OrderItem.objects.select_related("product"))
        )

    def get_serializer_class(self):
        return OrderCreateSerializer if self.action == "create" else OrderSerializer
