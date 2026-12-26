from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    OrderViewSet,
    SellerOrderViewSet,
    delivery_settings,
    seller_overview,
)

router = DefaultRouter()
router.register("orders", OrderViewSet, basename="order")
router.register("seller/orders", SellerOrderViewSet, basename="seller-order")

urlpatterns = [
    path("delivery-settings/", delivery_settings, name="delivery-settings"),
    path("seller/overview/", seller_overview, name="seller-overview"),
    *router.urls,
]
