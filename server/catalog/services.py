from django.db import transaction
from django.http import Http404

from .models import Product


@transaction.atomic
def set_product_stock(*, seller_id, product_id, stock):
    """Change a product's stock under the same row lock checkout uses."""
    product = (
        Product.objects.select_for_update()
        .select_related("seller", "category")
        .filter(pk=product_id, seller_id=seller_id)
        .first()
    )
    if product is None:
        raise Http404
    product.stock = stock
    product.save(update_fields=["stock", "updated_at"])
    return product
