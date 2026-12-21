import threading
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db import DatabaseError, connection
from django.test import TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from catalog.models import Category, Product

from .exceptions import OutOfStock
from .models import Order, OrderItem
from .services import place_order

User = get_user_model()

ORDERS_URL = "/api/orders/"

SHIPPING = {
    "shipping_name": "Asha Rao",
    "shipping_phone": "9999999999",
    "shipping_address": "12 Market Road, Pune",
}


class OrderApiTestCase(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.category = Category.objects.create(name="Mugs", slug="mugs")
        cls.seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )
        cls.buyer = User.objects.create_user(username="buyer", password="pw")
        cls.other_buyer = User.objects.create_user(username="other", password="pw")

    def make_product(self, price="100.00", stock=10, name="Mug"):
        return Product.objects.create(
            seller=self.seller,
            category=self.category,
            name=name,
            price=Decimal(price),
            stock=stock,
        )

    def checkout(self, items, **overrides):
        data = {**SHIPPING, "items": items, **overrides}
        return self.client.post(ORDERS_URL, data, format="json")

    def make_order(self, buyer=None):
        return Order.objects.create(
            buyer=buyer or self.buyer,
            subtotal=Decimal("100.00"),
            delivery_fee=Decimal("40.00"),
            total=Decimal("140.00"),
            **SHIPPING,
        )


class CheckoutTests(OrderApiTestCase):
    def test_anonymous_cannot_checkout(self):
        product = self.make_product()

        response = self.checkout([{"product_id": product.id, "quantity": 1}])

        self.assertEqual(response.status_code, 401)
        self.assertEqual(Order.objects.count(), 0)

    def test_checkout_creates_pending_order_and_decrements_stock(self):
        product = self.make_product(price="100.00", stock=5)
        self.client.force_authenticate(self.buyer)

        response = self.checkout([{"product_id": product.id, "quantity": 2}])

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["status"], "pending")
        self.assertEqual(response.data["status_display"], "Pending")
        self.assertEqual(response.data["subtotal"], "200.00")
        self.assertEqual(response.data["delivery_fee"], "40.00")
        self.assertEqual(response.data["total"], "240.00")
        self.assertEqual(response.data["shipping_name"], SHIPPING["shipping_name"])
        self.assertEqual(response.data["shipping_phone"], SHIPPING["shipping_phone"])
        self.assertEqual(
            response.data["shipping_address"], SHIPPING["shipping_address"]
        )

        item = response.data["items"][0]
        self.assertEqual(item["product"], product.id)
        self.assertEqual(item["product_name"], "Mug")
        self.assertEqual(item["price"], "100.00")
        self.assertEqual(item["quantity"], 2)
        self.assertEqual(item["line_total"], "200.00")
        self.assertIsNone(item["image_url"])

        product.refresh_from_db()
        self.assertEqual(product.stock, 3)
        order = Order.objects.get()
        self.assertEqual(order.buyer, self.buyer)
        self.assertEqual(order.items.get().price, Decimal("100.00"))

    def test_checkout_snapshots_price_for_multiple_products(self):
        first = self.make_product(name="Mug", price="10.50", stock=4)
        second = self.make_product(name="Plate", price="49.50", stock=4)
        self.client.force_authenticate(self.buyer)

        response = self.checkout(
            [
                {"product_id": second.id, "quantity": 3},
                {"product_id": first.id, "quantity": 2},
            ]
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["subtotal"], "169.50")
        self.assertEqual(response.data["delivery_fee"], "40.00")
        self.assertEqual(response.data["total"], "209.50")
        items = {item["product"]: item for item in response.data["items"]}
        self.assertEqual(items[first.id]["product_name"], "Mug")
        self.assertEqual(items[first.id]["price"], "10.50")
        self.assertEqual(items[first.id]["quantity"], 2)
        self.assertEqual(items[first.id]["line_total"], "21.00")
        self.assertEqual(items[second.id]["product_name"], "Plate")
        self.assertEqual(items[second.id]["price"], "49.50")
        self.assertEqual(items[second.id]["quantity"], 3)
        self.assertEqual(items[second.id]["line_total"], "148.50")

        first.refresh_from_db()
        second.refresh_from_db()
        self.assertEqual(first.stock, 2)
        self.assertEqual(second.stock, 1)

    def test_delivery_fee_is_40_below_500(self):
        product = self.make_product(price="499.99", stock=1)
        self.client.force_authenticate(self.buyer)

        response = self.checkout([{"product_id": product.id, "quantity": 1}])

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["subtotal"], "499.99")
        self.assertEqual(response.data["delivery_fee"], "40.00")
        self.assertEqual(response.data["total"], "539.99")

    def test_delivery_is_free_at_500(self):
        product = self.make_product(price="250.00", stock=2)
        self.client.force_authenticate(self.buyer)

        response = self.checkout([{"product_id": product.id, "quantity": 2}])

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["subtotal"], "500.00")
        self.assertEqual(response.data["delivery_fee"], "0.00")
        self.assertEqual(response.data["total"], "500.00")

    def test_client_cannot_set_prices_totals_or_status(self):
        product = self.make_product(price="100.00", stock=5)
        self.client.force_authenticate(self.buyer)

        response = self.checkout(
            [{"product_id": product.id, "quantity": 1, "price": "0.01"}],
            subtotal="0.01",
            delivery_fee="0.00",
            total="0.01",
            status="delivered",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["status"], "pending")
        self.assertEqual(response.data["subtotal"], "100.00")
        self.assertEqual(response.data["delivery_fee"], "40.00")
        self.assertEqual(response.data["total"], "140.00")
        self.assertEqual(response.data["items"][0]["price"], "100.00")
        order = Order.objects.get()
        self.assertEqual(order.total, Decimal("140.00"))
        self.assertEqual(order.status, Order.Status.PENDING)

    def test_seller_account_can_still_buy(self):
        product = self.make_product(stock=2)
        self.client.force_authenticate(self.seller)

        response = self.checkout([{"product_id": product.id, "quantity": 1}])

        self.assertEqual(response.status_code, 201)
        self.assertEqual(Order.objects.get().buyer, self.seller)
        product.refresh_from_db()
        self.assertEqual(product.stock, 1)

    def test_payload_cannot_choose_a_different_buyer(self):
        product = self.make_product(stock=2)
        self.client.force_authenticate(self.buyer)

        response = self.checkout(
            [{"product_id": product.id, "quantity": 1}],
            buyer=self.other_buyer.id,
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(Order.objects.get().buyer, self.buyer)

    def test_out_of_stock_product_is_409_with_zero_available(self):
        product = self.make_product(stock=0)
        self.client.force_authenticate(self.buyer)

        response = self.checkout([{"product_id": product.id, "quantity": 1}])

        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data["available"], 0)
        self.assertEqual(response.data["detail"], "Only 0 left of Mug.")
        self.assertEqual(Order.objects.count(), 0)

    def test_max_quantity_of_999_is_accepted(self):
        product = self.make_product(price="1.00", stock=1000)
        self.client.force_authenticate(self.buyer)

        response = self.checkout([{"product_id": product.id, "quantity": 999}])

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["items"][0]["quantity"], 999)
        self.assertEqual(response.data["subtotal"], "999.00")
        product.refresh_from_db()
        self.assertEqual(product.stock, 1)

    def test_insufficient_stock_is_409_and_rolls_back_everything(self):
        product = self.make_product(stock=1)
        self.client.force_authenticate(self.buyer)

        response = self.checkout([{"product_id": product.id, "quantity": 2}])

        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data["detail"], "Only 1 left of Mug.")
        self.assertEqual(response.data["product_id"], product.id)
        self.assertEqual(response.data["available"], 1)
        product.refresh_from_db()
        self.assertEqual(product.stock, 1)
        self.assertEqual(Order.objects.count(), 0)
        self.assertEqual(OrderItem.objects.count(), 0)

    def test_short_stock_on_a_later_item_rolls_back_the_earlier_item(self):
        plenty = self.make_product(name="Plenty", stock=10)
        scarce = self.make_product(name="Scarce", stock=1)
        self.client.force_authenticate(self.buyer)

        response = self.checkout(
            [
                {"product_id": plenty.id, "quantity": 3},
                {"product_id": scarce.id, "quantity": 2},
            ]
        )

        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data["product_id"], scarce.id)
        plenty.refresh_from_db()
        scarce.refresh_from_db()
        self.assertEqual(plenty.stock, 10)
        self.assertEqual(scarce.stock, 1)
        self.assertEqual(Order.objects.count(), 0)

    def test_unknown_product_is_400(self):
        product = self.make_product()
        self.client.force_authenticate(self.buyer)

        response = self.checkout(
            [
                {"product_id": product.id, "quantity": 1},
                {"product_id": 999999, "quantity": 1},
            ]
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.data["detail"], "One or more products no longer exist."
        )
        self.assertEqual(response.data["product_ids"], [999999])
        product.refresh_from_db()
        self.assertEqual(product.stock, 10)
        self.assertEqual(Order.objects.count(), 0)

    def test_duplicate_product_ids_is_400(self):
        product = self.make_product()
        self.client.force_authenticate(self.buyer)

        response = self.checkout(
            [
                {"product_id": product.id, "quantity": 1},
                {"product_id": product.id, "quantity": 1},
            ]
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("items", response.data)
        product.refresh_from_db()
        self.assertEqual(product.stock, 10)

    def test_empty_items_is_400(self):
        self.client.force_authenticate(self.buyer)

        response = self.checkout([])

        self.assertEqual(response.status_code, 400)
        self.assertIn("items", response.data)

    def test_invalid_quantities_are_400(self):
        product = self.make_product()
        self.client.force_authenticate(self.buyer)

        for quantity in (0, -1, "two", 1000):
            with self.subTest(quantity=quantity):
                response = self.checkout(
                    [{"product_id": product.id, "quantity": quantity}]
                )
                self.assertEqual(response.status_code, 400)
                self.assertIn("items", response.data)

        self.assertEqual(Order.objects.count(), 0)

    def test_missing_or_blank_shipping_fields_is_400(self):
        product = self.make_product()
        self.client.force_authenticate(self.buyer)
        items = [{"product_id": product.id, "quantity": 1}]

        for field in SHIPPING:
            with self.subTest(missing=field):
                data = {**SHIPPING, "items": items}
                del data[field]
                response = self.client.post(ORDERS_URL, data, format="json")
                self.assertEqual(response.status_code, 400)
                self.assertIn(field, response.data)

            with self.subTest(blank=field):
                data = {**SHIPPING, "items": items, field: "   "}
                response = self.client.post(ORDERS_URL, data, format="json")
                self.assertEqual(response.status_code, 400)
                self.assertIn(field, response.data)

        self.assertEqual(Order.objects.count(), 0)

    def test_shipping_address_longer_than_500_is_400(self):
        product = self.make_product()
        self.client.force_authenticate(self.buyer)

        response = self.checkout(
            [{"product_id": product.id, "quantity": 1}],
            shipping_address="x" * 501,
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("shipping_address", response.data)
        self.assertEqual(Order.objects.count(), 0)

    def test_more_than_50_items_is_400(self):
        self.client.force_authenticate(self.buyer)
        items = [
            {"product_id": product_id, "quantity": 1} for product_id in range(1, 52)
        ]

        response = self.checkout(items)

        self.assertEqual(response.status_code, 400)
        self.assertIn("items", response.data)
        self.assertEqual(Order.objects.count(), 0)

    def test_total_too_large_is_400_and_rolls_back(self):
        product = self.make_product(price="99999999.99", stock=1000)
        self.client.force_authenticate(self.buyer)

        response = self.checkout([{"product_id": product.id, "quantity": 999}])

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data["detail"], "Order total is too large.")
        product.refresh_from_db()
        self.assertEqual(product.stock, 1000)
        self.assertEqual(Order.objects.count(), 0)
        self.assertEqual(OrderItem.objects.count(), 0)


class OrderHistoryTests(OrderApiTestCase):
    def test_list_returns_only_callers_orders_newest_first(self):
        older = self.make_order()
        newer = self.make_order()
        self.make_order(buyer=self.other_buyer)
        self.client.force_authenticate(self.buyer)

        response = self.client.get(ORDERS_URL)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 2)
        self.assertEqual(
            [row["id"] for row in response.data["results"]], [newer.id, older.id]
        )
        self.assertEqual(
            set(response.data["results"][0]),
            {
                "id",
                "status",
                "status_display",
                "subtotal",
                "delivery_fee",
                "total",
                "shipping_name",
                "shipping_phone",
                "shipping_address",
                "created_at",
                "items",
            },
        )

    def test_list_is_paginated(self):
        for _ in range(21):
            self.make_order()
        self.client.force_authenticate(self.buyer)

        response = self.client.get(ORDERS_URL)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 21)
        self.assertEqual(len(response.data["results"]), 20)
        self.assertIsNotNone(response.data["next"])

    def test_last_page_holds_the_remainder_and_has_no_next(self):
        for _ in range(21):
            self.make_order()
        self.client.force_authenticate(self.buyer)

        response = self.client.get(ORDERS_URL, {"page": 2})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 21)
        self.assertEqual(len(response.data["results"]), 1)
        self.assertIsNone(response.data["next"])
        self.assertIsNotNone(response.data["previous"])

    def test_page_past_the_end_is_404(self):
        self.make_order()
        self.client.force_authenticate(self.buyer)

        response = self.client.get(ORDERS_URL, {"page": 2})

        self.assertEqual(response.status_code, 404)

    def test_orders_created_in_the_same_instant_break_ties_by_newest_id(self):
        fixed = timezone.now()
        older = self.make_order()
        newer = self.make_order()
        Order.objects.filter(pk__in=[older.id, newer.id]).update(created_at=fixed)
        self.client.force_authenticate(self.buyer)

        response = self.client.get(ORDERS_URL)

        self.assertEqual(
            [row["id"] for row in response.data["results"]], [newer.id, older.id]
        )

    def test_anonymous_cannot_list(self):
        self.make_order()

        response = self.client.get(ORDERS_URL)

        self.assertEqual(response.status_code, 401)

    def test_owner_can_retrieve_order_with_items(self):
        self.client.force_authenticate(self.buyer)
        created = self.checkout([{"product_id": self.make_product().id, "quantity": 1}])
        self.assertEqual(created.status_code, 201)

        response = self.client.get(reverse("order-detail", args=[created.data["id"]]))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["id"], created.data["id"])
        self.assertEqual(len(response.data["items"]), 1)

    def test_other_buyer_gets_404(self):
        order = self.make_order(buyer=self.other_buyer)
        self.client.force_authenticate(self.buyer)

        response = self.client.get(reverse("order-detail", args=[order.id]))

        self.assertEqual(response.status_code, 404)

    def test_anonymous_retrieve_is_401(self):
        order = self.make_order()

        response = self.client.get(reverse("order-detail", args=[order.id]))

        self.assertEqual(response.status_code, 401)

    def test_created_order_is_readable_after_product_is_deleted(self):
        product = self.make_product()
        self.client.force_authenticate(self.buyer)
        created = self.checkout([{"product_id": product.id, "quantity": 1}])
        self.assertEqual(created.status_code, 201)
        product.delete()

        response = self.client.get(reverse("order-detail", args=[created.data["id"]]))

        self.assertEqual(response.status_code, 200)
        item = response.data["items"][0]
        self.assertIsNone(item["product"])
        self.assertEqual(item["product_name"], "Mug")
        self.assertEqual(item["price"], "100.00")
        self.assertEqual(item["line_total"], "100.00")
        self.assertIsNone(item["image_url"])

    def test_order_keeps_its_snapshot_after_the_product_is_repriced(self):
        product = self.make_product(name="Mug", price="100.00", stock=5)
        self.client.force_authenticate(self.buyer)
        created = self.checkout([{"product_id": product.id, "quantity": 2}])
        self.assertEqual(created.status_code, 201)

        Product.objects.filter(pk=product.pk).update(
            name="Renamed Mug", price=Decimal("250.00")
        )

        response = self.client.get(reverse("order-detail", args=[created.data["id"]]))

        self.assertEqual(response.status_code, 200)
        item = response.data["items"][0]
        self.assertEqual(item["product_name"], "Mug")
        self.assertEqual(item["price"], "100.00")
        self.assertEqual(item["line_total"], "200.00")
        self.assertEqual(response.data["subtotal"], "200.00")
        self.assertEqual(response.data["total"], "240.00")

    def test_admin_only_sees_their_own_orders(self):
        theirs = self.make_order(buyer=self.other_buyer)
        admin = User.objects.create_user(username="admin", password="pw", is_staff=True)
        self.client.force_authenticate(admin)

        response = self.client.get(ORDERS_URL)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 0)
        self.assertEqual(
            self.client.get(reverse("order-detail", args=[theirs.id])).status_code,
            404,
        )

    def test_cannot_update_or_delete_an_order(self):
        order = self.make_order()
        self.client.force_authenticate(self.buyer)
        url = reverse("order-detail", args=[order.id])

        self.assertEqual(self.client.patch(url, {"status": "shipped"}).status_code, 405)
        self.assertEqual(self.client.delete(url).status_code, 405)


class PlaceOrderConcurrencyTests(TransactionTestCase):
    def test_last_item_is_sold_once(self):
        seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )
        category = Category.objects.create(name="Mugs", slug="mugs")
        product = Product.objects.create(
            seller=seller,
            category=category,
            name="Mug",
            price=Decimal("100.00"),
            stock=1,
        )
        buyers = [
            User.objects.create_user(username=f"buyer{index}", password="pw")
            for index in (1, 2)
        ]
        results = []

        def buy(buyer):
            try:
                place_order(buyer=buyer, items={product.id: 1}, shipping=SHIPPING)
                results.append("ok")
            except OutOfStock:
                results.append("out_of_stock")
            finally:
                connection.close()  # each thread has its own connection

        threads = [threading.Thread(target=buy, args=(buyer,)) for buyer in buyers]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()

        product.refresh_from_db()
        self.assertEqual(sorted(results), ["ok", "out_of_stock"])
        self.assertEqual(product.stock, 0)
        self.assertEqual(Order.objects.count(), 1)
        self.assertEqual(OrderItem.objects.count(), 1)

    def run_concurrent_orders(self, buyers, items_for):
        results = []

        def buy(buyer):
            try:
                place_order(buyer=buyer, items=items_for(buyer), shipping=SHIPPING)
                results.append("ok")
            except OutOfStock:
                results.append("out_of_stock")
            except DatabaseError as error:  # a deadlock would surface here
                results.append(f"error:{type(error).__name__}")
            finally:
                connection.close()  # each thread has its own connection

        threads = [threading.Thread(target=buy, args=(buyer,)) for buyer in buyers]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        return results

    def test_only_the_available_units_are_sold_under_contention(self):
        seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )
        category = Category.objects.create(name="Mugs", slug="mugs")
        product = Product.objects.create(
            seller=seller,
            category=category,
            name="Mug",
            price=Decimal("100.00"),
            stock=3,
        )
        buyers = [
            User.objects.create_user(username=f"buyer{index}", password="pw")
            for index in range(5)
        ]

        results = self.run_concurrent_orders(buyers, lambda buyer: {product.id: 1})

        product.refresh_from_db()
        self.assertEqual(results.count("ok"), 3)
        self.assertEqual(results.count("out_of_stock"), 2)
        self.assertEqual(product.stock, 0)
        self.assertEqual(Order.objects.count(), 3)
        self.assertEqual(OrderItem.objects.count(), 3)

    def test_orders_with_the_same_two_products_do_not_deadlock(self):
        seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )
        category = Category.objects.create(name="Mugs", slug="mugs")
        first = Product.objects.create(
            seller=seller,
            category=category,
            name="Mug",
            price=Decimal("100.00"),
            stock=1,
        )
        second = Product.objects.create(
            seller=seller,
            category=category,
            name="Plate",
            price=Decimal("100.00"),
            stock=1,
        )
        buyers = [
            User.objects.create_user(username=f"buyer{index}", password="pw")
            for index in (1, 2)
        ]
        item_orders = {
            buyers[0]: {first.id: 1, second.id: 1},
            buyers[1]: {second.id: 1, first.id: 1},  # opposite insertion order
        }

        results = self.run_concurrent_orders(buyers, item_orders.__getitem__)

        first.refresh_from_db()
        second.refresh_from_db()
        self.assertEqual(sorted(results), ["ok", "out_of_stock"])
        self.assertEqual((first.stock, second.stock), (0, 0))
        self.assertEqual(Order.objects.count(), 1)
        self.assertEqual(OrderItem.objects.count(), 2)
