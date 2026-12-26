from rest_framework.routers import DefaultRouter

from .views import VendorStaffViewSet

router = DefaultRouter()
router.register("staff", VendorStaffViewSet, basename="seller-staff")

urlpatterns = router.urls
