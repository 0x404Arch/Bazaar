from decimal import Decimal

from django.db import transaction
from django.db.models import Count, F, Q, Sum
from django.http import Http404

from catalog.models import LOW_STOCK_THRESHOLD, Product

from .exceptions import (
    DeliverySettingsMissing,
    InvalidStatusTransition,
    OrderTotalTooLarge,
    OutOfStock,
    UnknownProduct,
)
from .models import DeliveryFeeConfig, Order, OrderItem

MAX_TOTAL = Decimal("99999999.99")

STATUS_RANK = {
    Order.Status.PENDING: 0,
    Order.Status.CONFIRMED: 1,
    Order.Status.SHIPPED: 2,
    Order.Status.DELIVERED: 3,
}

ALLOWED_TRANSITIONS = {
    Order.Status.PENDING: {Order.Status.CONFIRMED, Order.Status.CANCELLED},
    Order.Status.CONFIRMED: {Order.Status.SHIPPED, Order.Status.CANCELLED},
    Order.Status.SHIPPED: {Order.Status.DELIVERED},
    Order.Status.DELIVERED: set(),
    Order.Status.CANCELLED: set(),
}


def derive_status(items):
    """Collapse item statuses into one order status.

    All cancelled items mean the order is cancelled. Otherwise the least
    advanced non-cancelled status wins, so the order is only shipped once every
    item has shipped. Input may be model instances or status strings.
    """
    statuses = [getattr(item, "status", item) for item in items]
    active = [status for status in statuses if status != Order.Status.CANCELLED]
    if not active:
        return Order.Status.CANCELLED if statuses else Order.Status.PENDING
    return min(active, key=STATUS_RANK.__getitem__)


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
    # Delivery settings are append-only, so this plain read is stable for the
    # rest of the transaction and the order can point at the exact row used.
    config = DeliveryFeeConfig.current()
    if config is None:
        raise DeliverySettingsMissing()
    delivery_fee = (
        Decimal("0.00")
        if config.free_delivery_above is not None
        and subtotal >= config.free_delivery_above
        else config.delivery_fee
    )
    total = subtotal + delivery_fee
    if total > MAX_TOTAL:
        raise OrderTotalTooLarge()
    order = Order.objects.create(
        buyer=buyer,
        subtotal=subtotal,
        delivery_fee=delivery_fee,
        total=total,
        delivery_fee_config=config,
        **shipping,
    )

    for product in products:
        quantity = items[product.id]
        product.stock -= quantity
        product.save(update_fields=["stock"])
        OrderItem.objects.create(
            order=order,
            product=product,
            seller=product.seller,
            product_name=product.name,
            price=product.price,
            quantity=quantity,
            status=Order.Status.PENDING,
        )

    return order


def _restore_stock(items):
    """Add cancelled quantities back to the products, locked in id order."""
    product_ids = [item.product_id for item in items if item.product_id is not None]
    if not product_ids:
        return
    products = {
        product.id: product
        for product in Product.objects.select_for_update()
        .filter(id__in=product_ids)
        .order_by("id")
    }
    for item in items:
        product = products.get(item.product_id)
        if product is None:
            continue
        product.stock += item.quantity
        product.save(update_fields=["stock"])


@transaction.atomic
def update_seller_order_status(*, seller, order_id, new_status):
    """Advance or cancel one seller's items in an order.

    Locks the order, then the seller's items, then products (same order as
    checkout for products). Another seller's id is a 404.
    """
    order = Order.objects.select_for_update().filter(pk=order_id).first()
    if order is None:
        raise Http404
    items = list(order.items.select_for_update().filter(seller=seller).order_by("id"))
    if not items:
        raise Http404

    current = derive_status(items)
    if new_status == current:
        return order
    if new_status not in ALLOWED_TRANSITIONS[current]:
        raise InvalidStatusTransition(current, new_status)

    newly_cancelled = []
    for item in items:
        if (
            new_status == Order.Status.CANCELLED
            and item.status != Order.Status.CANCELLED
        ):
            newly_cancelled.append(item)
        item.status = new_status
        item.save(update_fields=["status"])
    if newly_cancelled:
        _restore_stock(newly_cancelled)

    order.status = derive_status(list(order.items.all()))
    order.save(update_fields=["status", "updated_at"])
    return order


def seller_overview_data(seller):
    """Dashboard totals for one seller, in a constant number of queries."""
    product_stats = Product.objects.filter(seller=seller).aggregate(
        total=Count("id"),
        low_stock=Count("id", filter=Q(stock__lte=LOW_STOCK_THRESHOLD)),
        out_of_stock=Count("id", filter=Q(stock=0)),
    )
    order_count = Order.objects.filter(items__seller=seller).distinct().count()
    item_rows = (
        OrderItem.objects.filter(seller=seller)
        .values("status")
        .annotate(count=Count("id"), revenue=Sum(F("price") * F("quantity")))
    )
    items = {status: 0 for status in Order.Status.values}
    delivered_revenue = Decimal("0.00")
    for row in item_rows:
        if row["status"] in items:
            items[row["status"]] = row["count"]
        if row["status"] == Order.Status.DELIVERED:
            delivered_revenue = row["revenue"] or Decimal("0.00")
    return {
        "products": product_stats,
        "orders": {"total": order_count},
        "items": items,
        "delivered_revenue": f"{delivered_revenue:.2f}",
    }
