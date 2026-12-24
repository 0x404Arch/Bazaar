import posixpath
from decimal import Decimal
from typing import ClassVar
from uuid import uuid4

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models, transaction
from django.db.models.signals import post_delete, post_save, pre_save
from django.dispatch import receiver

LOW_STOCK_THRESHOLD = 5

IMAGE_FORMAT_SUFFIXES = {
    "JPEG": ".jpg",
    "PNG": ".png",
    "GIF": ".gif",
    "WEBP": ".webp",
}
FALLBACK_SUFFIXES = {".jpg", ".jpeg", ".png", ".gif", ".webp"}


def product_image_path(instance, filename):
    """Name uploads by detected image format, never by the client filename."""
    uploaded = getattr(instance.image, "_file", None)
    image = getattr(uploaded, "image", None)
    suffix = IMAGE_FORMAT_SUFFIXES.get(getattr(image, "format", None))
    if suffix is None:
        ext = posixpath.splitext(filename)[1].lower()
        suffix = ext if ext in FALLBACK_SUFFIXES else ""
    return f"products/{uuid4().hex}{suffix}"


class Category(models.Model):
    name = models.CharField(max_length=100, unique=True)
    slug = models.SlugField(unique=True)

    class Meta:
        ordering: ClassVar[list[str]] = ["id"]

    def __str__(self):
        return self.name


class Product(models.Model):
    seller = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="products"
    )
    category = models.ForeignKey(
        Category, on_delete=models.PROTECT, related_name="products"
    )
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True, max_length=2000)
    price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.01"))],
    )
    stock = models.PositiveIntegerField(default=0)
    image = models.ImageField(upload_to=product_image_path, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering: ClassVar[list[str]] = ["-created_at", "-id"]

    def __str__(self):
        return self.name


@receiver(pre_save, sender=Product)
def remember_previous_image(sender, instance, update_fields=None, **kwargs):
    previous = None
    if instance.pk and (update_fields is None or "image" in update_fields):
        previous = (
            Product.objects.filter(pk=instance.pk)
            .values_list("image", flat=True)
            .first()
        )
    instance._previous_image = previous


@receiver(post_save, sender=Product)
def delete_replaced_image(sender, instance, raw=False, **kwargs):
    previous = getattr(instance, "_previous_image", None)
    instance._previous_image = None
    if raw or not previous or previous == instance.image.name:
        return
    storage = instance.image.storage
    transaction.on_commit(lambda: storage.delete(previous))


@receiver(post_delete, sender=Product)
def delete_orphaned_image(sender, instance, **kwargs):
    name = instance.image.name
    if not name:
        return
    storage = instance.image.storage
    transaction.on_commit(lambda: storage.delete(name))
