---
name: checkout-concurrency
description: Use when writing, changing or reviewing checkout, order placement, stock or inventory code in the Django backend, so the same last item is never sold twice.
---

# Checkout concurrency

**The problem:** two buyers read `stock = 1` at the same time, both pass the check, both buy.
**The fix:** lock the product rows, check stock, decrement it and create the order, all in one transaction.

The names below (`Product`, `Order`, `OrderItem`, `OutOfStock`) are placeholders. Check the real models in `server/` before copying.

## Pattern

```python
from django.db import transaction


class OutOfStock(Exception):
    pass


@transaction.atomic
def place_order(user, quantities):  # quantities: {product_id: quantity}
    products = list(
        Product.objects.select_for_update().filter(id__in=quantities).order_by("id")
    )
    if len(products) != len(quantities):
        raise ValueError("Unknown product in order")

    order = Order.objects.create(buyer=user)
    for product in products:
        qty = quantities[product.id]
        if product.stock < qty:
            raise OutOfStock(product.id)
        product.stock -= qty
        product.save(update_fields=["stock"])
        OrderItem.objects.create(order=order, product=product, quantity=qty, price=product.price)
    return order
```

## Why each part is there

- `transaction.atomic`: if `OutOfStock` is raised, everything rolls back, including the order. Locks are released when the transaction ends.
- `select_for_update()`: a second buyer's query waits until the first transaction commits, then sees the updated stock.
- `order_by("id")`: every transaction locks rows in the same order, which prevents deadlocks.
- `list(...)`: querysets are lazy. The query must run inside the `atomic` block, otherwise Django raises `TransactionManagementError`.
- `price` is copied into `OrderItem` so a later price change does not alter past orders.

## Rules

- Never read stock, check it in Python and write it back without the lock.
- A stock check in a serializer is only for friendly errors. The locked check is the real guard.
- Do not call payment, email or other external services while holding the lock. Use `transaction.on_commit(...)` for work that must happen after the order is saved.
- Use `PositiveIntegerField` for `stock`. On PostgreSQL this adds a database CHECK so stock cannot go below zero even if the code has a bug.
- `select_for_update()` does nothing on SQLite. Development and tests must run on PostgreSQL.

## Simpler alternative

For a single product with no other steps, one conditional update is enough:

```python
updated = Product.objects.filter(id=product_id, stock__gte=qty).update(stock=F("stock") - qty)
if updated == 0:
    raise OutOfStock(product_id)
```

Use the locking pattern above when an order has several items or several writes.

## Required test

Test the last item being bought twice at the same time. It needs real transactions, so use `TransactionTestCase` (or `django_db(transaction=True)` with pytest-django) and a PostgreSQL test database.

```python
import threading
from django.db import connection
from django.test import TransactionTestCase


class LastItemTest(TransactionTestCase):
    def test_last_item_is_sold_once(self):
        product = Product.objects.create(name="Mug", price=299, stock=1)  # adapt to real fields
        results = []

        def buy(user):
            try:
                place_order(user, {product.id: 1})
                results.append("ok")
            except OutOfStock:
                results.append("out_of_stock")
            finally:
                connection.close()  # each thread has its own connection

        threads = [threading.Thread(target=buy, args=(u,)) for u in (user_a, user_b)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        product.refresh_from_db()
        self.assertEqual(sorted(results), ["ok", "out_of_stock"])
        self.assertEqual(product.stock, 0)
```

A threaded test cannot prove there is no race, but it fails often when the lock is missing. Keep it in the suite as a regression test.
