from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import OrderViewSet, SellerOrderViewSet, delivery_settings

router = DefaultRouter()
router.register("orders", OrderViewSet, basename="order")
router.register("seller/orders", SellerOrderViewSet, basename="seller-order")

urlpatterns = [
    path("delivery-settings/", delivery_settings, name="delivery-settings"),
    *router.urls,
]
