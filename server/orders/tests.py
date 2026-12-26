import re
import threading
from decimal import Decimal

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.db import DatabaseError, connection
from django.db.migrations.executor import MigrationExecutor
from django.db.models.deletion import ProtectedError
from django.test import RequestFactory, TestCase, TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from accounts.models import VendorStaff
from catalog.models import Category, Product

from .admin import OrderItemInline
from .exceptions import DeliverySettingsMissing, OutOfStock
from .models import DeliveryFeeConfig, Order, OrderItem
from .services import place_order, update_seller_order_status

User = get_user_model()

ORDERS_URL = "/api/orders/"
SELLER_ORDERS_URL = "/api/seller/orders/"
SELLER_OVERVIEW_URL = "/api/seller/overview/"

SHIPPING = {
    "shipping_name": "Asha Rao",
    "shipping_phone": "9999999999",
    "shipping_address": "12 Market Road, Pune",
}

SELLER_ORDER_FIELDS = {
    "id",
    "status",
    "status_display",
    "created_at",
    "shipping_name",
    "shipping_phone",
    "shipping_address",
    "item_total",
    "items",
}


class OrderApiTestCase(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.category = Category.objects.create(name="Mugs", slug="mugs")
        cls.seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )
        cls.other_seller = User.objects.create_user(
            username="other_seller", password="pw", is_seller=True
        )
        cls.buyer = User.objects.create_user(username="buyer", password="pw")
        cls.other_buyer = User.objects.create_user(username="other", password="pw")

    def make_product(self, price="100.00", stock=10, name="Mug", seller=None):
        return Product.objects.create(
            seller=seller or self.seller,
            category=self.category,
            name=name,
            price=Decimal(price),
            stock=stock,
        )

    def seller_status_url(self, order):
        return reverse("seller-order-set-status", args=[order.id])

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

    def place(self, product, quantity=1, buyer=None):
        self.client.force_authenticate(buyer or self.buyer)
        response = self.checkout([{"product_id": product.id, "quantity": quantity}])
        self.assertEqual(response.status_code, 201)
        return Order.objects.get(pk=response.data["id"])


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
        self.assertEqual(item["status"], "pending")
        self.assertEqual(item["status_display"], "Pending")

        product.refresh_from_db()
        self.assertEqual(product.stock, 3)
        order = Order.objects.get()
        self.assertEqual(order.buyer, self.buyer)
        order_item = order.items.get()
        self.assertEqual(order_item.price, Decimal("100.00"))
        self.assertEqual(order_item.seller, self.seller)
        self.assertEqual(order_item.status, Order.Status.PENDING)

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

    def test_checkout_without_delivery_settings_is_503_and_changes_nothing(self):
        DeliveryFeeConfig.objects.all().delete()
        product = self.make_product(stock=3)
        self.client.force_authenticate(self.buyer)

        response = self.checkout([{"product_id": product.id, "quantity": 1}])

        self.assertEqual(response.status_code, 503)
        self.assertEqual(
            response.data["detail"], "Delivery settings are not configured."
        )
        product.refresh_from_db()
        self.assertEqual(product.stock, 3)
        self.assertEqual(Order.objects.count(), 0)
        self.assertEqual(OrderItem.objects.count(), 0)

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


class SellerOrderListTests(OrderApiTestCase):
    def test_seller_lists_only_orders_with_their_items_newest_first(self):
        own = self.make_product(name="Own")
        other = self.make_product(name="Other", seller=self.other_seller)
        first = self.place(own)
        self.place(other)
        mixed = self.place(own, quantity=2)
        self.place(other)
        self.client.force_authenticate(self.seller)

        response = self.client.get(SELLER_ORDERS_URL)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 2)
        self.assertEqual(
            [row["id"] for row in response.data["results"]],
            [mixed.id, first.id],
        )
        # Newest first is based on creation, not insertion above.
        self.assertEqual(set(response.data["results"][0]), SELLER_ORDER_FIELDS)
        self.assertNotIn("buyer", response.data["results"][0])

    def test_mixed_order_returns_only_sellers_items_and_item_total(self):
        own = self.make_product(name="Own", price="100.00", stock=10)
        other = self.make_product(
            name="Other", price="50.00", stock=10, seller=self.other_seller
        )
        self.client.force_authenticate(self.buyer)
        response = self.checkout(
            [
                {"product_id": own.id, "quantity": 2},
                {"product_id": other.id, "quantity": 3},
            ]
        )
        self.assertEqual(response.status_code, 201)
        order = Order.objects.get()
        self.assertEqual(response.data["subtotal"], "350.00")
        self.assertEqual(response.data["total"], "390.00")

        self.client.force_authenticate(self.seller)
        mine = self.client.get(SELLER_ORDERS_URL)
        self.client.force_authenticate(self.other_seller)
        theirs = self.client.get(SELLER_ORDERS_URL)

        self.assertEqual(mine.status_code, 200)
        row = mine.data["results"][0]
        self.assertEqual(row["id"], order.id)
        self.assertEqual(row["item_total"], "200.00")
        self.assertEqual(len(row["items"]), 1)
        self.assertEqual(row["items"][0]["product"], own.id)
        self.assertEqual(row["items"][0]["quantity"], 2)
        self.assertEqual(row["items"][0]["line_total"], "200.00")
        self.assertEqual(row["items"][0]["status"], "pending")
        self.assertNotIn("subtotal", row)
        self.assertNotIn("delivery_fee", row)
        self.assertNotIn("total", row)

        other_row = theirs.data["results"][0]
        self.assertEqual(other_row["item_total"], "150.00")
        self.assertEqual(len(other_row["items"]), 1)
        self.assertEqual(other_row["items"][0]["product"], other.id)

    def test_other_sellers_order_is_not_listed(self):
        other = self.make_product(name="Other", seller=self.other_seller)
        order = self.place(other)
        self.client.force_authenticate(self.seller)

        listed = self.client.get(SELLER_ORDERS_URL)
        update = self.client.post(
            self.seller_status_url(order), {"status": "cancelled"}, format="json"
        )

        self.assertEqual(listed.status_code, 200)
        self.assertEqual(listed.data["count"], 0)
        self.assertEqual(listed.data["results"], [])
        self.assertEqual(update.status_code, 404)

    def test_order_still_listed_after_its_product_is_deleted(self):
        product = self.make_product(name="Mug")
        order = self.place(product, quantity=2)
        product.delete()
        self.client.force_authenticate(self.seller)

        response = self.client.get(SELLER_ORDERS_URL)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        row = response.data["results"][0]
        self.assertEqual(row["id"], order.id)
        self.assertEqual(row["item_total"], "200.00")
        item = row["items"][0]
        self.assertIsNone(item["product"])
        self.assertEqual(item["product_name"], "Mug")
        self.assertEqual(item["status"], "pending")
        self.assertIsNone(item["image_url"])
        self.assertEqual(OrderItem.objects.get().seller, self.seller)

    def test_buyer_and_anonymous_and_non_seller_admin_are_rejected(self):
        product = self.make_product()
        order = self.place(product)
        url = self.seller_status_url(order)

        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.get(SELLER_ORDERS_URL).status_code, 401)
        self.assertEqual(
            self.client.post(url, {"status": "confirmed"}, format="json").status_code,
            401,
        )

        self.client.force_authenticate(self.buyer)
        self.assertEqual(self.client.get(SELLER_ORDERS_URL).status_code, 403)
        self.assertEqual(
            self.client.post(url, {"status": "confirmed"}, format="json").status_code,
            403,
        )

        admin = User.objects.create_user(username="staff", password="pw", is_staff=True)
        self.client.force_authenticate(admin)
        self.assertEqual(self.client.get(SELLER_ORDERS_URL).status_code, 403)

    def test_status_filter_looks_only_at_the_callers_items(self):
        own = self.make_product(name="Own", stock=20)
        other = self.make_product(name="Other", seller=self.other_seller, stock=20)
        pending = self.place(own)
        confirmed = self.place(own)
        shipped = self.place(own)
        other_confirmed = self.place(other)
        mixed = self.place(own)
        OrderItem.objects.create(
            order=mixed,
            product=other,
            seller=self.other_seller,
            product_name=other.name,
            price=other.price,
            quantity=1,
        )
        update_seller_order_status(
            seller=self.seller, order_id=confirmed.id, new_status="confirmed"
        )
        update_seller_order_status(
            seller=self.seller, order_id=shipped.id, new_status="confirmed"
        )
        update_seller_order_status(
            seller=self.seller, order_id=shipped.id, new_status="shipped"
        )
        update_seller_order_status(
            seller=self.other_seller,
            order_id=other_confirmed.id,
            new_status="confirmed",
        )
        update_seller_order_status(
            seller=self.other_seller, order_id=mixed.id, new_status="confirmed"
        )
        self.client.force_authenticate(self.seller)

        def ids(status=None):
            params = {"status": status} if status is not None else {}
            response = self.client.get(SELLER_ORDERS_URL, params)
            self.assertEqual(response.status_code, 200)
            return [row["id"] for row in response.data["results"]]

        self.assertEqual(ids("pending"), [mixed.id, pending.id])
        self.assertEqual(ids("confirmed"), [confirmed.id])
        self.assertEqual(ids("shipped"), [shipped.id])
        self.assertEqual(ids("cancelled"), [])
        self.assertEqual(ids("bogus"), [mixed.id, shipped.id, confirmed.id, pending.id])
        mixed_row = next(
            row
            for row in self.client.get(SELLER_ORDERS_URL, {"status": "pending"}).data[
                "results"
            ]
            if row["id"] == mixed.id
        )
        self.assertEqual(mixed_row["status"], "pending")
        self.assertEqual(len(mixed_row["items"]), 1)

    def test_list_is_paginated(self):
        product = self.make_product(stock=50)
        orders = [self.place(product) for _ in range(21)]
        self.client.force_authenticate(self.seller)

        first_page = self.client.get(SELLER_ORDERS_URL)
        second_page = self.client.get(SELLER_ORDERS_URL, {"page": 2})

        self.assertEqual(first_page.status_code, 200)
        self.assertEqual(first_page.data["count"], 21)
        self.assertEqual(len(first_page.data["results"]), 20)
        self.assertIsNotNone(first_page.data["next"])
        self.assertEqual(first_page.data["results"][0]["id"], orders[-1].id)
        self.assertEqual(second_page.status_code, 200)
        self.assertEqual(
            [row["id"] for row in second_page.data["results"]], [orders[0].id]
        )
        self.assertIsNone(second_page.data["next"])


class SellerOrderStatusTests(OrderApiTestCase):
    def setUp(self):
        self.product = self.make_product(stock=100, price="100.00")

    def post_status(self, order, status):
        self.client.force_authenticate(self.seller)
        return self.client.post(
            self.seller_status_url(order), {"status": status}, format="json"
        )

    def test_allowed_transitions_update_item_and_order_status(self):
        order = self.place(self.product, quantity=2)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 98)

        for target, label in (
            ("confirmed", "Confirmed"),
            ("shipped", "Shipped"),
            ("delivered", "Delivered"),
        ):
            with self.subTest(status=target):
                response = self.post_status(order, target)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.data["status"], target)
                self.assertEqual(response.data["status_display"], label)
                self.assertEqual(response.data["items"][0]["status"], target)
                self.assertEqual(response.data["items"][0]["status_display"], label)
                order.refresh_from_db()
                self.assertEqual(order.status, target)
                self.assertEqual(order.items.get().status, target)
                self.product.refresh_from_db()
                self.assertEqual(self.product.stock, 98)
                self.assertEqual(order.total, Decimal("240.00"))

    def test_illegal_transitions_return_400(self):
        order = self.place(self.product)
        for target in ("shipped", "delivered"):
            response = self.post_status(order, target)
            self.assertEqual(response.status_code, 400)
            self.assertEqual(
                response.data["detail"],
                f"Cannot change status from pending to {target}.",
            )

        self.assertEqual(self.post_status(order, "confirmed").status_code, 200)
        for target in ("delivered", "pending"):
            response = self.post_status(order, target)
            self.assertEqual(response.status_code, 400)
            self.assertEqual(
                response.data["detail"],
                f"Cannot change status from confirmed to {target}.",
            )

        self.assertEqual(self.post_status(order, "shipped").status_code, 200)
        for target in ("confirmed", "pending", "cancelled"):
            response = self.post_status(order, target)
            self.assertEqual(response.status_code, 400)
            self.assertEqual(
                response.data["detail"],
                f"Cannot change status from shipped to {target}.",
            )

        self.assertEqual(self.post_status(order, "delivered").status_code, 200)
        for target in ("confirmed", "shipped", "cancelled", "pending"):
            response = self.post_status(order, target)
            self.assertEqual(response.status_code, 400)
            self.assertEqual(
                response.data["detail"],
                f"Cannot change status from delivered to {target}.",
            )

        cancelled = self.place(self.product)
        self.assertEqual(self.post_status(cancelled, "cancelled").status_code, 200)
        for target in ("confirmed", "shipped", "delivered", "pending"):
            response = self.post_status(cancelled, target)
            self.assertEqual(response.status_code, 400)
            self.assertEqual(
                response.data["detail"],
                f"Cannot change status from cancelled to {target}.",
            )

    def test_same_status_is_idempotent_and_cancel_restores_stock_once(self):
        order = self.place(self.product, quantity=2)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 98)

        noop = self.post_status(order, "pending")
        self.assertEqual(noop.status_code, 200)
        self.assertEqual(noop.data["status"], "pending")

        first = self.post_status(order, "cancelled")
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.data["status"], "cancelled")
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 100)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.CANCELLED)

        second = self.post_status(order, "cancelled")
        self.assertEqual(second.status_code, 200)
        self.assertEqual(second.data["status"], "cancelled")
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 100)

    def test_cancel_after_confirmed_restores_stock(self):
        order = self.place(self.product, quantity=3)
        self.assertEqual(self.post_status(order, "confirmed").status_code, 200)

        response = self.post_status(order, "cancelled")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["status"], "cancelled")
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 100)

    def test_mixed_order_cancellation_only_touches_sellers_items_and_stock(self):
        other_product = self.make_product(
            name="Other", price="50.00", stock=5, seller=self.other_seller
        )
        self.client.force_authenticate(self.buyer)
        response = self.checkout(
            [
                {"product_id": self.product.id, "quantity": 3},
                {"product_id": other_product.id, "quantity": 2},
            ]
        )
        self.assertEqual(response.status_code, 201)
        order = Order.objects.get()
        self.product.refresh_from_db()
        other_product.refresh_from_db()
        self.assertEqual((self.product.stock, other_product.stock), (97, 3))

        first = self.post_status(order, "cancelled")
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.data["status"], "cancelled")
        self.assertEqual(first.data["item_total"], "300.00")
        self.assertEqual(len(first.data["items"]), 1)
        self.assertEqual(first.data["items"][0]["status"], "cancelled")
        self.product.refresh_from_db()
        other_product.refresh_from_db()
        self.assertEqual((self.product.stock, other_product.stock), (100, 3))
        statuses = dict(order.items.values_list("seller_id", "status"))
        self.assertEqual(statuses[self.seller.id], "cancelled")
        self.assertEqual(statuses[self.other_seller.id], "pending")
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.PENDING)
        self.assertEqual(order.subtotal, Decimal("400.00"))

        self.client.force_authenticate(self.other_seller)
        second = self.client.post(
            self.seller_status_url(order), {"status": "cancelled"}, format="json"
        )
        self.assertEqual(second.status_code, 200)
        self.assertEqual(second.data["status"], "cancelled")
        self.assertEqual(second.data["item_total"], "100.00")
        other_product.refresh_from_db()
        self.assertEqual(other_product.stock, 5)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.CANCELLED)

    def test_mixed_order_status_is_least_advanced_item_status(self):
        other_product = self.make_product(
            name="Other", price="50.00", stock=10, seller=self.other_seller
        )
        self.client.force_authenticate(self.buyer)
        response = self.checkout(
            [
                {"product_id": self.product.id, "quantity": 1},
                {"product_id": other_product.id, "quantity": 1},
            ]
        )
        self.assertEqual(response.status_code, 201)
        order = Order.objects.get()

        self.assertEqual(self.post_status(order, "confirmed").status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.PENDING)

        self.client.force_authenticate(self.other_seller)
        other_url = self.seller_status_url(order)
        self.assertEqual(
            self.client.post(
                other_url, {"status": "confirmed"}, format="json"
            ).status_code,
            200,
        )
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.CONFIRMED)

        self.assertEqual(self.post_status(order, "shipped").status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.CONFIRMED)

        self.assertEqual(self.post_status(order, "delivered").status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.CONFIRMED)

        self.client.force_authenticate(self.other_seller)
        for target in ("shipped", "delivered"):
            self.assertEqual(
                self.client.post(
                    other_url, {"status": target}, format="json"
                ).status_code,
                200,
            )
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.DELIVERED)

    def test_buyer_sees_per_item_status_after_a_seller_updates(self):
        other_product = self.make_product(
            name="Other", price="50.00", stock=10, seller=self.other_seller
        )
        self.client.force_authenticate(self.buyer)
        response = self.checkout(
            [
                {"product_id": self.product.id, "quantity": 1},
                {"product_id": other_product.id, "quantity": 1},
            ]
        )
        self.assertEqual(response.status_code, 201)
        order = Order.objects.get()

        self.assertEqual(self.post_status(order, "confirmed").status_code, 200)

        self.client.force_authenticate(self.buyer)
        detail = self.client.get(reverse("order-detail", args=[order.id]))

        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.data["status"], "pending")
        items = {item["product"]: item for item in detail.data["items"]}
        self.assertEqual(items[self.product.id]["status"], "confirmed")
        self.assertEqual(items[self.product.id]["status_display"], "Confirmed")
        self.assertEqual(items[other_product.id]["status"], "pending")
        self.assertEqual(items[other_product.id]["status_display"], "Pending")

    def test_cancel_skips_deleted_product_and_handles_zero_stock(self):
        deleted = self.make_product(name="Deleted", stock=5)
        kept = self.make_product(name="Kept", stock=2)
        self.client.force_authenticate(self.buyer)
        response = self.checkout(
            [
                {"product_id": deleted.id, "quantity": 2},
                {"product_id": kept.id, "quantity": 2},
            ]
        )
        self.assertEqual(response.status_code, 201)
        order = Order.objects.get()
        kept.refresh_from_db()
        self.assertEqual(kept.stock, 0)
        deleted.delete()

        result = self.post_status(order, "cancelled")

        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.data["status"], "cancelled")
        kept.refresh_from_db()
        self.assertEqual(kept.stock, 2)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.CANCELLED)

    def test_unknown_order_and_invalid_payload(self):
        order = self.place(self.product)
        self.client.force_authenticate(self.seller)

        unknown = self.client.post(
            reverse("seller-order-set-status", args=[999999]),
            {"status": "confirmed"},
            format="json",
        )
        missing = self.client.post(self.seller_status_url(order), {}, format="json")
        invalid = self.client.post(
            self.seller_status_url(order), {"status": "refunded"}, format="json"
        )

        self.assertEqual(unknown.status_code, 404)
        self.assertEqual(missing.status_code, 400)
        self.assertIn("status", missing.data)
        self.assertEqual(invalid.status_code, 400)
        self.assertIn("status", invalid.data)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.PENDING)


class SameOriginEnforcementTests(OrderApiTestCase):
    def test_cross_site_checkout_is_403_and_changes_nothing(self):
        product = self.make_product(stock=5)
        self.client.force_authenticate(self.buyer)
        data = {**SHIPPING, "items": [{"product_id": product.id, "quantity": 2}]}

        response = self.client.post(
            ORDERS_URL, data, format="json", HTTP_ORIGIN="http://evil.example"
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(Order.objects.count(), 0)
        self.assertEqual(OrderItem.objects.count(), 0)
        product.refresh_from_db()
        self.assertEqual(product.stock, 5)

    def test_cross_site_seller_status_is_403_and_changes_nothing(self):
        product = self.make_product(stock=5)
        order = self.place(product)
        self.client.force_authenticate(self.seller)

        response = self.client.post(
            self.seller_status_url(order),
            {"status": "confirmed"},
            format="json",
            HTTP_ORIGIN="http://evil.example",
        )

        self.assertEqual(response.status_code, 403)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.PENDING)
        self.assertEqual(order.items.get().status, Order.Status.PENDING)

    def test_same_origin_checkout_and_status_succeed(self):
        product = self.make_product(stock=5)
        self.client.force_authenticate(self.buyer)
        data = {**SHIPPING, "items": [{"product_id": product.id, "quantity": 1}]}

        created = self.client.post(
            ORDERS_URL, data, format="json", HTTP_ORIGIN="http://localhost"
        )

        self.assertEqual(created.status_code, 201)
        product.refresh_from_db()
        self.assertEqual(product.stock, 4)
        order = Order.objects.get(pk=created.data["id"])

        self.client.force_authenticate(self.seller)
        updated = self.client.post(
            self.seller_status_url(order),
            {"status": "confirmed"},
            format="json",
            HTTP_ORIGIN="http://localhost",
        )

        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.data["status"], "confirmed")


class PlaceOrderConcurrencyTests(TransactionTestCase):
    def setUp(self):
        # TransactionTestCase flushes tables, including the seed migration row.
        DeliveryFeeConfig.objects.create(
            delivery_fee=Decimal("40.00"), free_delivery_above=Decimal("500.00")
        )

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


class SellerOrderStatusConcurrencyTests(TransactionTestCase):
    def setUp(self):
        DeliveryFeeConfig.objects.create(
            delivery_fee=Decimal("40.00"), free_delivery_above=Decimal("500.00")
        )
        self.category = Category.objects.create(name="Mugs", slug="mugs")
        self.seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )
        self.buyer = User.objects.create_user(username="buyer", password="pw")
        self.product = Product.objects.create(
            seller=self.seller,
            category=self.category,
            name="Mug",
            price=Decimal("100.00"),
            stock=5,
        )
        self.order = place_order(
            buyer=self.buyer, items={self.product.id: 2}, shipping=SHIPPING
        )

    def test_concurrent_double_cancel_restores_stock_once(self):
        results = {}

        def cancel(name):
            try:
                update_seller_order_status(
                    seller=self.seller,
                    order_id=self.order.id,
                    new_status="cancelled",
                )
                results[name] = "ok"
            except DatabaseError as error:
                results[name] = f"error:{type(error).__name__}"
            finally:
                connection.close()  # each thread has its own connection

        threads = [threading.Thread(target=cancel, args=(name,)) for name in ("a", "b")]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()

        self.product.refresh_from_db()
        self.order.refresh_from_db()
        self.assertEqual(results, {"a": "ok", "b": "ok"})
        self.assertEqual(self.product.stock, 5)
        self.assertEqual(self.order.status, Order.Status.CANCELLED)
        self.assertEqual(self.order.items.get().status, Order.Status.CANCELLED)


class DeliveryFeeServiceTests(TestCase):
    def setUp(self):
        self.seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )
        self.buyer = User.objects.create_user(username="buyer", password="pw")
        self.category = Category.objects.create(name="Mugs", slug="mugs")
        self.product = Product.objects.create(
            seller=self.seller,
            category=self.category,
            name="Mug",
            price=Decimal("100.00"),
            stock=10,
        )

    def place(self, quantity=1):
        return place_order(
            buyer=self.buyer,
            items={self.product.id: quantity},
            shipping=SHIPPING,
        )

    def test_seeded_settings_charge_below_threshold(self):
        order = self.place(quantity=4)

        self.assertEqual(order.subtotal, Decimal("400.00"))
        self.assertEqual(order.delivery_fee, Decimal("40.00"))
        self.assertEqual(order.total, Decimal("440.00"))

    def test_orders_at_or_above_threshold_are_free(self):
        free = place_order(
            buyer=self.buyer,
            items={self.product.id: 5},
            shipping=SHIPPING,
        )
        self.assertEqual(free.subtotal, Decimal("500.00"))
        self.assertEqual(free.delivery_fee, Decimal("0.00"))
        self.assertEqual(free.total, Decimal("500.00"))

    def test_new_config_fee_without_threshold_applies_to_every_order(self):
        config = DeliveryFeeConfig.objects.create(
            delivery_fee=Decimal("30.00"), free_delivery_above=None
        )

        order = place_order(
            buyer=self.buyer,
            items={self.product.id: 10},
            shipping=SHIPPING,
        )

        self.assertEqual(order.subtotal, Decimal("1000.00"))
        self.assertEqual(order.delivery_fee, Decimal("30.00"))
        self.assertEqual(order.total, Decimal("1030.00"))
        self.assertEqual(order.delivery_fee_config, config)

    def test_zero_fee_means_free_delivery_everywhere(self):
        DeliveryFeeConfig.objects.create(
            delivery_fee=Decimal("0.00"), free_delivery_above=None
        )

        order = self.place(quantity=1)

        self.assertEqual(order.delivery_fee, Decimal("0.00"))
        self.assertEqual(order.total, Decimal("100.00"))

    def test_custom_threshold_boundary(self):
        DeliveryFeeConfig.objects.create(
            delivery_fee=Decimal("30.00"), free_delivery_above=Decimal("300.00")
        )

        # 3 * 100 = 300 exactly reaches the threshold.
        at_threshold = place_order(
            buyer=self.buyer,
            items={self.product.id: 3},
            shipping=SHIPPING,
        )
        self.assertEqual(at_threshold.subtotal, Decimal("300.00"))
        self.assertEqual(at_threshold.delivery_fee, Decimal("0.00"))

        cheaper = Product.objects.create(
            seller=self.seller,
            category=self.category,
            name="Sticker",
            price=Decimal("299.99"),
            stock=2,
        )
        below = place_order(
            buyer=self.buyer,
            items={cheaper.id: 1},
            shipping=SHIPPING,
        )
        self.assertEqual(below.subtotal, Decimal("299.99"))
        self.assertEqual(below.delivery_fee, Decimal("30.00"))
        self.assertEqual(below.total, Decimal("329.99"))

    def test_order_links_to_the_exact_config_row_used(self):
        seed = DeliveryFeeConfig.current()
        first = place_order(
            buyer=self.buyer,
            items={self.product.id: 1},
            shipping=SHIPPING,
        )
        self.assertEqual(first.delivery_fee_config, seed)

        newer = DeliveryFeeConfig.objects.create(
            delivery_fee=Decimal("30.00"), free_delivery_above=Decimal("500.00")
        )
        second = place_order(
            buyer=self.buyer,
            items={self.product.id: 1},
            shipping=SHIPPING,
        )
        self.assertEqual(second.delivery_fee_config, newer)
        first.refresh_from_db()
        self.assertEqual(first.delivery_fee_config, seed)
        self.assertEqual(first.delivery_fee, Decimal("40.00"))

    def test_same_created_at_resolves_to_the_newest_id(self):
        fixed = timezone.now()
        older = DeliveryFeeConfig.objects.create(
            delivery_fee=Decimal("30.00"), free_delivery_above=None
        )
        newer = DeliveryFeeConfig.objects.create(
            delivery_fee=Decimal("25.00"), free_delivery_above=None
        )
        DeliveryFeeConfig.objects.filter(pk__in=[older.pk, newer.pk]).update(
            created_at=fixed
        )

        self.assertEqual(DeliveryFeeConfig.current(), newer)

    def test_config_used_by_an_order_cannot_be_deleted(self):
        config = DeliveryFeeConfig.current()
        order = self.place(quantity=1)

        with self.assertRaises(ProtectedError):
            config.delete()

        order.refresh_from_db()
        self.assertEqual(order.delivery_fee_config, config)

    def test_missing_settings_raises_503_shape_and_changes_nothing(self):
        DeliveryFeeConfig.objects.all().delete()

        with self.assertRaises(DeliverySettingsMissing):
            self.place(quantity=2)

        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 10)
        self.assertEqual(Order.objects.count(), 0)
        self.assertEqual(OrderItem.objects.count(), 0)
        error = DeliverySettingsMissing()
        self.assertEqual(error.status_code, 503)
        self.assertEqual(error.default_code, "delivery_settings_missing")
        self.assertEqual(error.detail, "Delivery settings are not configured.")


class DeliverySettingsApiTests(OrderApiTestCase):
    def test_anonymous_gets_current_settings(self):
        response = self.client.get("/api/delivery-settings/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {"delivery_fee": "40.00", "free_delivery_above": "500.00"},
        )

    def test_garbage_or_expired_access_token_cookie_is_ignored(self):
        self.client.cookies["access_token"] = "not-a-real-jwt"

        response = self.client.get("/api/delivery-settings/")

        self.assertEqual(response.status_code, 200)

    def test_latest_config_is_returned(self):
        DeliveryFeeConfig.objects.create(
            delivery_fee=Decimal("30.00"), free_delivery_above=None
        )

        response = self.client.get("/api/delivery-settings/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {"delivery_fee": "30.00", "free_delivery_above": None},
        )

    def test_missing_config_is_404(self):
        DeliveryFeeConfig.objects.all().delete()

        response = self.client.get("/api/delivery-settings/")

        self.assertEqual(response.status_code, 404)
        self.assertEqual(
            response.json(), {"detail": "Delivery settings are not configured."}
        )

    def test_post_is_405(self):
        response = self.client.post("/api/delivery-settings/", {})

        self.assertEqual(response.status_code, 405)
        self.assertEqual(DeliveryFeeConfig.objects.count(), 1)

    def test_put_patch_and_delete_are_405(self):
        for method in ("put", "patch", "delete"):
            with self.subTest(method=method):
                response = getattr(self.client, method)("/api/delivery-settings/")
                self.assertEqual(response.status_code, 405)
        self.assertEqual(DeliveryFeeConfig.objects.count(), 1)

    def test_checkout_uses_server_settings_and_ignores_client_fee(self):
        config = DeliveryFeeConfig.objects.create(
            delivery_fee=Decimal("30.00"), free_delivery_above=None
        )
        product = self.make_product(price="100.00", stock=5)
        self.client.force_authenticate(self.buyer)

        response = self.checkout(
            [{"product_id": product.id, "quantity": 1}],
            delivery_fee="0.00",
            total="1.00",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["delivery_fee"], "30.00")
        self.assertEqual(response.data["total"], "130.00")
        self.assertEqual(Order.objects.get().delivery_fee_config, config)


class DeliveryFeeAdminTests(TestCase):
    def setUp(self):
        self.url = reverse("admin:orders_deliveryfeeconfig_changelist")
        self.admin_user = User.objects.create_superuser(
            username="admin", email="admin@example.com", password="S3curePass!"
        )

    def test_superuser_sees_current_summary_and_history(self):
        seed = DeliveryFeeConfig.current()
        newer = DeliveryFeeConfig.objects.create(
            delivery_fee=Decimal("30.00"), free_delivery_above=None
        )
        self.client.force_login(self.admin_user)

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Settings")
        self.assertContains(response, "Global delivery fee")
        self.assertContains(response, "Current fee:")
        self.assertContains(response, "₹30.00")
        self.assertContains(response, "no free-delivery threshold")
        self.assertContains(response, "Update delivery settings")
        self.assertContains(response, "History")
        self.assertEqual(list(response.context["history"]), [newer, seed])

    def test_valid_post_appends_one_row_and_redirects(self):
        before = list(
            DeliveryFeeConfig.objects.order_by("id").values_list(
                "id", "delivery_fee", "free_delivery_above"
            )
        )
        self.client.force_login(self.admin_user)

        response = self.client.post(
            self.url,
            {"delivery_fee": "30.00", "free_delivery_above": "300.00"},
        )

        self.assertEqual(response.status_code, 302)
        self.assertEqual(response["Location"], self.url)
        self.assertEqual(DeliveryFeeConfig.objects.count(), len(before) + 1)
        current = DeliveryFeeConfig.current()
        self.assertEqual(current.delivery_fee, Decimal("30.00"))
        self.assertEqual(current.free_delivery_above, Decimal("300.00"))
        self.assertEqual(
            list(
                DeliveryFeeConfig.objects.order_by("id").values_list(
                    "id", "delivery_fee", "free_delivery_above"
                )
            )[: len(before)],
            before,
        )

    def test_blank_threshold_is_allowed(self):
        self.client.force_login(self.admin_user)

        response = self.client.post(
            self.url, {"delivery_fee": "30.00", "free_delivery_above": ""}
        )

        self.assertEqual(response.status_code, 302)
        current = DeliveryFeeConfig.current()
        self.assertEqual(current.delivery_fee, Decimal("30.00"))
        self.assertIsNone(current.free_delivery_above)

    def test_invalid_posts_return_200_with_errors_and_insert_nothing(self):
        cases = [
            {"delivery_fee": "-1.00", "free_delivery_above": ""},
            {"delivery_fee": "30.00", "free_delivery_above": "0"},
            {"delivery_fee": "abc", "free_delivery_above": ""},
            {"delivery_fee": "30.00", "free_delivery_above": "abc"},
            {"delivery_fee": "", "free_delivery_above": ""},
        ]
        self.client.force_login(self.admin_user)
        total = DeliveryFeeConfig.objects.count()

        for data in cases:
            with self.subTest(data=data):
                response = self.client.post(self.url, data)
                self.assertEqual(response.status_code, 200)
                self.assertTrue(response.context["form"].errors)
                self.assertEqual(DeliveryFeeConfig.objects.count(), total)

    def test_anonymous_is_redirected_to_login(self):
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, 302)
        self.assertIn("/admin/login/", response["Location"])

    def test_anonymous_post_redirects_and_adds_nothing(self):
        response = self.client.post(self.url, {"delivery_fee": "30.00"})

        self.assertEqual(response.status_code, 302)
        self.assertIn("/admin/login/", response["Location"])
        self.assertEqual(DeliveryFeeConfig.objects.count(), 1)

    def test_non_staff_user_is_denied(self):
        buyer = User.objects.create_user(username="buyer", password="pw")
        self.client.force_login(buyer)

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, 302)
        self.assertIn("/admin/login/", response["Location"])

    def test_staff_without_model_permission_is_403(self):
        staff = User.objects.create_user(username="staff", password="pw", is_staff=True)
        self.client.force_login(staff)

        self.assertEqual(self.client.get(self.url).status_code, 403)
        self.assertEqual(
            self.client.post(self.url, {"delivery_fee": "30.00"}).status_code, 403
        )

    def test_staff_with_only_view_permission_is_read_only(self):
        staff = User.objects.create_user(
            username="viewer", password="pw", is_staff=True
        )
        staff.user_permissions.add(
            Permission.objects.get(codename="view_deliveryfeeconfig")
        )
        self.client.force_login(staff)

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, 200)
        self.assertNotContains(response, "Update delivery settings")
        self.assertEqual(
            self.client.post(self.url, {"delivery_fee": "30.00"}).status_code, 403
        )

    def test_direct_add_change_delete_routes_are_denied(self):
        config = DeliveryFeeConfig.current()
        self.client.force_login(self.admin_user)
        total = DeliveryFeeConfig.objects.count()

        add_url = reverse("admin:orders_deliveryfeeconfig_add")
        change_url = reverse("admin:orders_deliveryfeeconfig_change", args=[config.pk])
        delete_url = reverse("admin:orders_deliveryfeeconfig_delete", args=[config.pk])

        self.assertEqual(self.client.get(add_url).status_code, 403)
        self.assertEqual(
            self.client.post(
                add_url, {"delivery_fee": "30.00", "free_delivery_above": ""}
            ).status_code,
            403,
        )
        # Django renders the change page read-only because the view permission
        # is unchanged; no edit or delete can be submitted.
        self.assertEqual(self.client.get(change_url).status_code, 200)
        self.assertEqual(
            self.client.post(change_url, {"delivery_fee": "30.00"}).status_code, 403
        )
        self.assertEqual(self.client.get(delete_url).status_code, 403)
        self.assertEqual(self.client.post(delete_url, {"post": "yes"}).status_code, 403)
        self.assertEqual(DeliveryFeeConfig.objects.count(), total)
        config.refresh_from_db()
        self.assertEqual(config.delivery_fee, Decimal("40.00"))

    def test_admin_permission_flags_are_false(self):
        model_admin = admin.site._registry[DeliveryFeeConfig]
        request = RequestFactory().get("/")
        request.user = self.admin_user

        self.assertFalse(model_admin.has_add_permission(request))
        self.assertFalse(model_admin.has_change_permission(request))
        self.assertFalse(model_admin.has_delete_permission(request))

    def test_page_html_has_csrf_valid_forms_history_headers_and_null_dash(self):
        seed = DeliveryFeeConfig.current()
        newer = DeliveryFeeConfig.objects.create(
            delivery_fee=Decimal("30.00"), free_delivery_above=None
        )
        self.client.force_login(self.admin_user)

        response = self.client.get(self.url)
        html = response.content.decode()

        self.assertEqual(response.status_code, 200)
        self.assertIn("csrfmiddlewaretoken", html)
        # The admin logout form plus the settings form; neither is nested.
        forms = re.findall(
            r"<form\b[^>]*>.*?</form>",
            html,
            flags=re.IGNORECASE | re.DOTALL,
        )
        self.assertGreaterEqual(len(forms), 2)
        self.assertEqual(
            len(re.findall(r"<form\b", html, flags=re.IGNORECASE)), len(forms)
        )
        for form in forms:
            self.assertEqual(form.lower().count("<form"), 1)
        for header in ("Amount", "Free above", "Set at"):
            self.assertIn(header, html)
        # Null threshold renders an em dash in the history table.
        self.assertIn("&mdash;", html)
        self.assertIn("no free-delivery threshold", html)
        self.assertIn("₹30.00", html)
        # Each history row shows a formatted date.
        dates = re.findall(r"\d{2} [A-Z][a-z]{2} \d{4}, \d{2}:\d{2} [ap]\.m\.", html)
        self.assertEqual(len(dates), 2)
        self.assertEqual(list(response.context["history"]), [newer, seed])

    def test_post_with_an_existing_id_still_appends_and_never_edits(self):
        seed = DeliveryFeeConfig.current()
        self.client.force_login(self.admin_user)

        response = self.client.post(
            self.url,
            {
                "id": str(seed.pk),
                "pk": str(seed.pk),
                "delivery_fee": "30.00",
                "free_delivery_above": "",
            },
        )

        self.assertEqual(response.status_code, 302)
        self.assertEqual(DeliveryFeeConfig.objects.count(), 2)
        seed.refresh_from_db()
        self.assertEqual(seed.delivery_fee, Decimal("40.00"))
        self.assertEqual(seed.free_delivery_above, Decimal("500.00"))
        self.assertEqual(DeliveryFeeConfig.current().delivery_fee, Decimal("30.00"))

    def test_empty_settings_page_renders_empty_states_and_still_allows_update(self):
        DeliveryFeeConfig.objects.all().delete()
        self.client.force_login(self.admin_user)

        response = self.client.get(self.url)
        html = response.content.decode()

        self.assertEqual(response.status_code, 200)
        self.assertIn("No delivery fee has been set yet.", html)
        self.assertIn("No changes yet.", html)
        self.assertIn("Update delivery settings", html)
        self.assertIsNone(response.context["current"])
        self.assertIsNone(response.context["current_age"])
        self.assertEqual(list(response.context["history"]), [])

        post = self.client.post(
            self.url, {"delivery_fee": "25.00", "free_delivery_above": "250.00"}
        )
        self.assertEqual(post.status_code, 302)
        self.assertEqual(DeliveryFeeConfig.objects.count(), 1)
        self.assertEqual(DeliveryFeeConfig.current().delivery_fee, Decimal("25.00"))

    def test_valid_post_redirect_shows_the_new_current_setting(self):
        self.client.force_login(self.admin_user)

        response = self.client.post(
            self.url,
            {"delivery_fee": "30.00", "free_delivery_above": "300.00"},
            follow=True,
        )

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "₹30.00")
        self.assertContains(response, "free delivery above ₹300.00")
        self.assertContains(response, "Delivery settings updated.")

    def test_delivery_settings_pages_have_no_header_refresh_button(self):
        config = DeliveryFeeConfig.current()
        self.client.force_login(self.admin_user)

        changelist = self.client.get(self.url)
        self.assertEqual(changelist.status_code, 200)
        self.assertContains(changelist, 'class="settings-refresh"')
        self.assertNotContains(changelist, 'class="refresh-button"')
        self.assertNotContains(changelist, 'onclick="window.location.reload()"')
        self.assertContains(changelist, 'id="user-tools"')

        change = self.client.get(
            reverse("admin:orders_deliveryfeeconfig_change", args=[config.pk])
        )
        self.assertEqual(change.status_code, 200)
        self.assertNotContains(change, 'class="refresh-button"')
        self.assertNotContains(change, 'onclick="window.location.reload()"')
        self.assertContains(change, 'id="user-tools"')

        invalid = self.client.post(self.url, {"delivery_fee": "-1"})
        self.assertEqual(invalid.status_code, 200)
        self.assertNotContains(invalid, 'class="refresh-button"')
        self.assertNotContains(invalid, 'onclick="window.location.reload()"')


class OrderItemBackfillMigrationTests(TransactionTestCase):
    """0004 fills status and seller on order items that predate the migration."""

    before = "0003_seed_delivery_fee_config"
    after = "0004_orderitem_seller_orderitem_status"

    def migrate(self, name):
        executor = MigrationExecutor(connection)
        executor.migrate([("orders", name)])
        nodes = [
            node if node[0] != "orders" else ("orders", name)
            for node in executor.loader.graph.leaf_nodes()
        ]
        # Other apps stay at their leaves while orders is pinned to `name`.
        return executor.loader.project_state(nodes).apps

    def test_backfill_copies_status_from_order_and_seller_from_product(self):
        old_apps = self.migrate(self.before)
        try:
            User = old_apps.get_model("accounts", "User")
            Category = old_apps.get_model("catalog", "Category")
            Product = old_apps.get_model("catalog", "Product")
            HistoricalOrder = old_apps.get_model("orders", "Order")
            OldItem = old_apps.get_model("orders", "OrderItem")

            seller = User.objects.create(username="old_seller")
            other_seller = User.objects.create(username="old_other_seller")
            buyer = User.objects.create(username="old_buyer")
            category = Category.objects.create(name="Old Mugs", slug="old-mugs")
            mugs = Product.objects.create(
                seller=seller,
                category=category,
                name="Old Mug",
                price=Decimal("100.00"),
                stock=5,
            )
            plates = Product.objects.create(
                seller=other_seller,
                category=category,
                name="Old Plate",
                price=Decimal("50.00"),
                stock=5,
            )

            def make_order(status):
                return HistoricalOrder.objects.create(
                    buyer=buyer,
                    status=status,
                    subtotal=Decimal("100.00"),
                    delivery_fee=Decimal("40.00"),
                    total=Decimal("140.00"),
                    **SHIPPING,
                )

            shipped = make_order("shipped")
            own_item = OldItem.objects.create(
                order=shipped,
                product=mugs,
                product_name=mugs.name,
                price=mugs.price,
                quantity=2,
            )
            deleted_product_item = OldItem.objects.create(
                order=shipped,
                product=None,
                product_name="Gone",
                price=Decimal("10.00"),
                quantity=1,
            )
            pending_item = OldItem.objects.create(
                order=make_order("pending"),
                product=plates,
                product_name=plates.name,
                price=plates.price,
                quantity=1,
            )

            new_apps = self.migrate(self.after)
            NewItem = new_apps.get_model("orders", "OrderItem")

            own_row = NewItem.objects.get(pk=own_item.pk)
            deleted_row = NewItem.objects.get(pk=deleted_product_item.pk)
            pending_row = NewItem.objects.get(pk=pending_item.pk)

            self.assertEqual(
                (own_row.status, own_row.seller_id), ("shipped", seller.pk)
            )
            self.assertEqual(
                (deleted_row.status, deleted_row.seller_id), ("shipped", None)
            )
            self.assertEqual(
                (pending_row.status, pending_row.seller_id),
                ("pending", other_seller.pk),
            )
        finally:
            self.migrate(self.after)


class OrderAdminTests(TestCase):
    def setUp(self):
        self.admin_user = User.objects.create_superuser(username="admin", password="pw")
        self.buyer = User.objects.create_user(username="buyer", password="pw")
        self.client.force_login(self.admin_user)

    def make_order(self, status):
        return Order.objects.create(
            buyer=self.buyer,
            status=status,
            subtotal=Decimal("100.00"),
            delivery_fee=Decimal("40.00"),
            total=Decimal("140.00"),
            **SHIPPING,
        )

    def test_order_item_inline_status_and_seller_are_readonly(self):
        inline = OrderItemInline(Order, admin.site)

        self.assertIn("seller", inline.readonly_fields)
        self.assertIn("status", inline.readonly_fields)

    def test_order_changelist_actions_filter_and_status_query(self):
        pending = self.make_order(Order.Status.PENDING)
        self.make_order(Order.Status.DELIVERED)
        url = reverse("admin:orders_order_changelist")

        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)
        self.assertNotContains(response, "<h1>Select order to change</h1>")
        self.assertContains(response, 'name="status__exact"')
        self.assertContains(response, "All statuses")
        self.assertContains(response, 'class="order-result-count"')
        self.assertContains(response, "Total Orders: 2")
        self.assertContains(response, 'class="order-action-group"')
        self.assertContains(response, 'aria-label="Edit order"')
        self.assertContains(response, 'aria-label="Delete order"')
        self.assertNotContains(response, 'name="action"')
        self.assertIsNone(admin.site._registry[Order].list_display_links)
        content = response.content.decode()
        self.assertContains(response, '<table id="result_list">')
        self.assertContains(response, 'class="order-result-count"')
        self.assertNotContains(response, "No results found.")
        self.assertLess(
            content.index('class="order-result-count"'),
            content.index('<table id="result_list">'),
        )
        self.assertEqual(
            list(
                self.client.get(url, {"status__exact": Order.Status.PENDING})
                .context["cl"]
                .result_list
            ),
            [pending],
        )

    def test_view_only_user_does_not_see_order_action_buttons(self):
        self.make_order(Order.Status.PENDING)
        viewer = User.objects.create_user(
            username="viewer", password="pw", is_staff=True
        )
        view_permission = Permission.objects.get(
            content_type__app_label="orders", codename="view_order"
        )
        viewer.user_permissions.add(view_permission)
        self.client.force_login(viewer)

        response = self.client.get(reverse("admin:orders_order_changelist"))

        self.assertEqual(response.status_code, 200)
        self.assertNotContains(response, 'aria-label="Edit order"')
        self.assertNotContains(response, 'aria-label="Delete order"')

    def test_empty_order_changelist_renders_table_with_empty_state(self):
        response = self.client.get(reverse("admin:orders_order_changelist"))

        self.assertEqual(response.status_code, 200)
        content = response.content.decode()
        self.assertContains(response, '<table id="result_list">')
        thead = content.split("<thead>", 1)[1].split("</thead>", 1)[0]
        for label in ("ID", "Buyer", "Status", "Total", "Created at", "Actions"):
            self.assertIn(label, thead)
        self.assertContains(response, 'class="empty-state"')
        self.assertContains(response, "No results found.")
        self.assertContains(response, "Total Orders: 0")
        self.assertEqual(response.context["cl"].result_count, 0)
        self.assertNotContains(response, 'class="order-action-group"')
        self.assertNotContains(response, 'aria-label="Edit order"')


class VendorStaffOrderAccessTests(OrderApiTestCase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.orders_staff = User.objects.create_user(
            username="orders-staff", password="pw"
        )
        cls.products_staff = User.objects.create_user(
            username="products-staff", password="pw"
        )
        cls.empty_staff = User.objects.create_user(
            username="empty-staff", password="pw"
        )
        VendorStaff.objects.create(
            seller=cls.seller,
            user=cls.orders_staff,
            permissions=["manage_orders"],
        )
        VendorStaff.objects.create(
            seller=cls.seller,
            user=cls.products_staff,
            permissions=["manage_products"],
        )
        VendorStaff.objects.create(
            seller=cls.seller, user=cls.empty_staff, permissions=[]
        )

    def test_orders_staff_lists_only_vendor_orders(self):
        own = self.make_product(name="Own")
        other = self.make_product(name="Other", seller=self.other_seller)
        own_order = self.place(own)
        self.place(other)

        self.client.force_authenticate(self.seller)
        seller_response = self.client.get(SELLER_ORDERS_URL)
        self.assertEqual(seller_response.status_code, 200)
        self.assertEqual(seller_response.data["count"], 1)

        self.client.force_authenticate(self.orders_staff)
        response = self.client.get(SELLER_ORDERS_URL)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        row = response.data["results"][0]
        self.assertEqual(row["id"], own_order.id)
        self.assertEqual(set(row), SELLER_ORDER_FIELDS)
        self.assertEqual([item["product"] for item in row["items"]], [own.id])

    def test_orders_staff_updates_vendor_order_status(self):
        product = self.make_product(name="Own")
        order = self.place(product)
        other = self.make_product(name="Other", seller=self.other_seller)
        other_order = self.place(other)

        self.client.force_authenticate(self.orders_staff)
        response = self.client.post(
            self.seller_status_url(order), {"status": "confirmed"}, format="json"
        )
        other_update = self.client.post(
            self.seller_status_url(other_order), {"status": "confirmed"}, format="json"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["status"], "confirmed")
        self.assertEqual(response.data["items"][0]["status"], "confirmed")
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.CONFIRMED)
        self.assertEqual(other_update.status_code, 404)
        other_order.refresh_from_db()
        self.assertEqual(other_order.status, Order.Status.PENDING)

    def test_products_only_and_no_permission_staff_are_403(self):
        product = self.make_product()
        order = self.place(product)
        url = self.seller_status_url(order)

        for user in (self.products_staff, self.empty_staff):
            with self.subTest(user=user.username):
                self.client.force_authenticate(user)
                listed = self.client.get(SELLER_ORDERS_URL)
                updated = self.client.post(url, {"status": "confirmed"}, format="json")
                overview = self.client.get(SELLER_OVERVIEW_URL)
                self.assertEqual(listed.status_code, 403)
                self.assertEqual(updated.status_code, 403)
                self.assertEqual(overview.status_code, 403)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.PENDING)

    def test_other_vendors_orders_staff_lists_nothing_and_cannot_update(self):
        other_orders_staff = User.objects.create_user(
            username="other-orders-staff", password="pw"
        )
        VendorStaff.objects.create(
            seller=self.other_seller,
            user=other_orders_staff,
            permissions=["manage_orders"],
        )
        own = self.make_product(name="Own")
        order = self.place(own)
        self.client.force_authenticate(other_orders_staff)

        listed = self.client.get(SELLER_ORDERS_URL)
        updated = self.client.post(
            self.seller_status_url(order), {"status": "confirmed"}, format="json"
        )
        overview = self.client.get(SELLER_OVERVIEW_URL)

        self.assertEqual(listed.status_code, 200)
        self.assertEqual(listed.data["count"], 0)
        self.assertEqual(updated.status_code, 404)
        self.assertEqual(overview.status_code, 403)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.PENDING)


class SellerOverviewTests(OrderApiTestCase):
    def overview(self):
        return self.client.get(SELLER_OVERVIEW_URL)

    def test_url_and_non_sellers_are_rejected(self):
        self.assertEqual(reverse("seller-overview"), SELLER_OVERVIEW_URL)
        product = self.make_product()
        self.place(product)
        staff = User.objects.create_user(username="staff-overview", password="pw")
        VendorStaff.objects.create(
            seller=self.seller,
            user=staff,
            permissions=["manage_products", "manage_orders"],
        )
        admin = User.objects.create_user(
            username="admin-overview", password="pw", is_staff=True
        )

        self.client.force_authenticate(user=None)
        self.assertEqual(self.overview().status_code, 401)
        for user in (self.buyer, staff, admin):
            with self.subTest(user=user.username):
                self.client.force_authenticate(user)
                self.assertEqual(self.overview().status_code, 403)
        self.client.force_authenticate(self.seller)
        self.assertEqual(self.overview().status_code, 200)

    def test_empty_seller_overview_has_exact_shape(self):
        self.client.force_authenticate(self.seller)

        response = self.overview()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data,
            {
                "products": {"total": 0, "low_stock": 0, "out_of_stock": 0},
                "orders": {"total": 0},
                "items": {
                    "pending": 0,
                    "confirmed": 0,
                    "shipped": 0,
                    "delivered": 0,
                    "cancelled": 0,
                },
                "delivered_revenue": "0.00",
            },
        )

    def test_products_counts_low_stock_includes_zero(self):
        for index, stock in enumerate((10, 5, 0, 6)):
            self.make_product(name=f"Product {index}", stock=stock)
        self.make_product(name="Other", stock=0, seller=self.other_seller)
        self.client.force_authenticate(self.seller)

        response = self.overview()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data["products"],
            {"total": 4, "low_stock": 2, "out_of_stock": 1},
        )
        self.assertEqual(response.data["orders"], {"total": 0})
        self.assertEqual(response.data["delivered_revenue"], "0.00")

    def test_mixed_order_counts_once_and_only_own_items_and_revenue(self):
        own = self.make_product(name="Own", price="100.00", stock=20)
        other = self.make_product(
            name="Other", price="50.00", stock=20, seller=self.other_seller
        )
        self.client.force_authenticate(self.buyer)
        response = self.checkout(
            [
                {"product_id": own.id, "quantity": 2},
                {"product_id": other.id, "quantity": 3},
            ]
        )
        self.assertEqual(response.status_code, 201)
        order = Order.objects.get(pk=response.data["id"])
        other_only = self.checkout([{"product_id": other.id, "quantity": 1}])
        self.assertEqual(other_only.status_code, 201)

        self.client.force_authenticate(self.seller)
        for status in ("confirmed", "shipped", "delivered"):
            updated = self.client.post(
                self.seller_status_url(order), {"status": status}, format="json"
            )
            self.assertEqual(updated.status_code, 200)

        mine = self.overview()
        self.assertEqual(mine.status_code, 200)
        self.assertEqual(mine.data["orders"], {"total": 1})
        self.assertEqual(
            mine.data["items"],
            {
                "pending": 0,
                "confirmed": 0,
                "shipped": 0,
                "delivered": 1,
                "cancelled": 0,
            },
        )
        self.assertEqual(mine.data["delivered_revenue"], "200.00")

        self.client.force_authenticate(self.other_seller)
        theirs = self.overview()
        self.assertEqual(theirs.status_code, 200)
        self.assertEqual(theirs.data["orders"], {"total": 2})
        self.assertEqual(
            theirs.data["items"],
            {
                "pending": 2,
                "confirmed": 0,
                "shipped": 0,
                "delivered": 0,
                "cancelled": 0,
            },
        )
        self.assertEqual(theirs.data["delivered_revenue"], "0.00")

    def test_overview_reflects_stock_and_status_updates(self):
        product = self.make_product(name="Mug", price="25.00", stock=5)
        stock_url = f"/api/products/{product.id}/stock/"
        self.client.force_authenticate(self.seller)

        zeroed = self.client.post(stock_url, {"stock": 0}, format="json")
        self.assertEqual(zeroed.status_code, 200)
        self.assertEqual(
            self.overview().data["products"],
            {"total": 1, "low_stock": 1, "out_of_stock": 1},
        )

        restocked = self.client.post(stock_url, {"stock": 5}, format="json")
        self.assertEqual(restocked.status_code, 200)
        self.assertEqual(
            self.overview().data["products"],
            {"total": 1, "low_stock": 1, "out_of_stock": 0},
        )

        order = self.place(product, quantity=2)
        self.client.force_authenticate(self.seller)
        pending = self.overview()
        self.assertEqual(pending.data["orders"], {"total": 1})
        self.assertEqual(pending.data["items"]["pending"], 1)
        self.assertEqual(pending.data["delivered_revenue"], "0.00")

        for status in ("confirmed", "shipped"):
            updated = self.client.post(
                self.seller_status_url(order), {"status": status}, format="json"
            )
            self.assertEqual(updated.status_code, 200)
        shipped = self.overview()
        self.assertEqual(shipped.data["items"]["shipped"], 1)
        self.assertEqual(shipped.data["items"]["delivered"], 0)

        delivered = self.client.post(
            self.seller_status_url(order), {"status": "delivered"}, format="json"
        )
        self.assertEqual(delivered.status_code, 200)
        finished = self.overview()
        self.assertEqual(finished.data["items"]["delivered"], 1)
        self.assertEqual(finished.data["delivered_revenue"], "50.00")
