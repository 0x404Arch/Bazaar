from decimal import Decimal

from django.db import transaction

from catalog.models import Product

from .exceptions import OrderTotalTooLarge, OutOfStock, UnknownProduct
from .models import Order, OrderItem

DELIVERY_FEE = Decimal("40.00")
FREE_DELIVERY_FROM = Decimal("500.00")
MAX_TOTAL = Decimal("99999999.99")


@transaction.atomic
def place_order(*, buyer, items, shipping):
    """Create a paid-on-delivery order for `items` ({product_id: quantity}).

    Product rows are locked until the transaction ends, so the same last item
    cannot be sold twice. Prices come from the database, never from the client.
    """
    # list() must run here: the queryset is lazy and the lock needs the atomic block.
    # order_by("id") gives every checkout the same lock order, so they cannot deadlock.
    products = list(
        Product.objects.select_for_update().filter(id__in=items).order_by("id")
    )
    missing = set(items) - {product.id for product in products}
    if missing:
        raise UnknownProduct(sorted(missing))

    for product in products:
        if product.stock < items[product.id]:
            raise OutOfStock(product.id, product.name, product.stock)

    subtotal = sum(
        (product.price * items[product.id] for product in products), Decimal("0.00")
    )
    delivery_fee = Decimal("0.00") if subtotal >= FREE_DELIVERY_FROM else DELIVERY_FEE
    total = subtotal + delivery_fee
    if total > MAX_TOTAL:
        raise OrderTotalTooLarge()
    order = Order.objects.create(
        buyer=buyer,
        subtotal=subtotal,
        delivery_fee=delivery_fee,
        total=total,
        **shipping,
    )

    for product in products:
        quantity = items[product.id]
        product.stock -= quantity
        product.save(update_fields=["stock"])
        OrderItem.objects.create(
            order=order,
            product=product,
            product_name=product.name,
            price=product.price,
            quantity=quantity,
        )

    return order
