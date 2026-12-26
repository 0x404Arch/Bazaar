from typing import ClassVar

from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    """Base user. A seller is any user the admin has flagged with `is_seller`."""

    is_seller = models.BooleanField(default=False)


class VendorStaff(models.Model):
    """A non-seller account acting for one seller with a subset of permissions."""

    class Permission(models.TextChoices):
        MANAGE_PRODUCTS = "manage_products", "Manage products"
        MANAGE_ORDERS = "manage_orders", "Manage orders"

    seller = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="vendor_staff",
    )
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="vendor_staff_membership",
    )
    permissions = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering: ClassVar[list[str]] = ["id"]
        verbose_name_plural = "vendor staff"

    def __str__(self):
        return f"{self.user.username} (staff of {self.seller.username})"
