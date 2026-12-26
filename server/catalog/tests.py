import os
import re
import shutil
import tempfile
import threading
from decimal import Decimal
from io import BytesIO
from urllib.parse import parse_qs, urlsplit

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import DatabaseError, connection, transaction
from django.test import TestCase, TransactionTestCase, override_settings
from django.urls import reverse
from PIL import Image
from rest_framework.test import APITestCase

from accounts.models import VendorStaff
from orders.exceptions import OutOfStock
from orders.models import DeliveryFeeConfig, Order, OrderItem
from orders.services import place_order

from .models import Category, Product
from .services import set_product_stock

User = get_user_model()

CATEGORY_LIST_URL = "/api/categories/"
PRODUCT_LIST_URL = "/api/products/"
MINE_URL = "/api/products/mine/"

MEDIA_ROOT = tempfile.mkdtemp()

SEEDED_SLUGS = [
    "fresh-produce",
    "groceries",
    "fashion",
    "home-living",
    "electronics",
    "beauty-care",
    "sports",
]

PRODUCT_FIELDS = {
    "id",
    "name",
    "description",
    "price",
    "stock",
    "is_low_stock",
    "category",
    "category_name",
    "category_slug",
    "seller",
    "seller_username",
    "image_url",
    "created_at",
    "updated_at",
}


def tearDownModule():
    shutil.rmtree(MEDIA_ROOT, ignore_errors=True)


def make_image(name="product.png", size=(8, 8), padding=0):
    buffer = BytesIO()
    Image.new("RGB", size, "red").save(buffer, format="PNG")
    return SimpleUploadedFile(
        name, buffer.getvalue() + b"\0" * padding, content_type="image/png"
    )


def make_image_with_format(name, image_format):
    buffer = BytesIO()
    Image.new("RGB", (8, 8), "red").save(buffer, format=image_format)
    return SimpleUploadedFile(
        name, buffer.getvalue(), content_type=f"image/{image_format.lower()}"
    )


@override_settings(MEDIA_ROOT=MEDIA_ROOT)
class CategoryApiTests(APITestCase):
    def test_anonymous_list_returns_seeded_categories_in_order(self):
        response = self.client.get(CATEGORY_LIST_URL)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 7)
        self.assertEqual(
            [row["slug"] for row in response.data["results"]], SEEDED_SLUGS
        )
        self.assertEqual(
            set(response.data["results"][0]),
            {"id", "name", "slug", "product_count"},
        )
        self.assertEqual(response.data["results"][0]["name"], "Fresh Produce")
        self.assertEqual(response.data["results"][0]["product_count"], 0)

    def test_product_count_includes_out_of_stock_products(self):
        seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )
        produce = Category.objects.get(slug="fresh-produce")
        for name, stock in (("Apples", 3), ("Pears", 0)):
            Product.objects.create(
                seller=seller,
                category=produce,
                name=name,
                price=Decimal("1.00"),
                stock=stock,
            )

        response = self.client.get(CATEGORY_LIST_URL)

        self.assertEqual(response.status_code, 200)
        counts = {row["slug"]: row["product_count"] for row in response.data["results"]}
        self.assertEqual(counts["fresh-produce"], 2)
        self.assertEqual(counts["groceries"], 0)
        self.assertEqual(sum(counts.values()), 2)

    def test_seller_cannot_create_update_or_delete(self):
        seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )
        self.client.force_authenticate(seller)
        category = Category.objects.first()

        self.assertEqual(
            self.client.post(
                CATEGORY_LIST_URL, {"name": "Toys", "slug": "toys"}
            ).status_code,
            405,
        )
        self.assertEqual(
            self.client.put(
                f"{CATEGORY_LIST_URL}{category.id}/",
                {"name": "Toys", "slug": "toys"},
            ).status_code,
            405,
        )
        self.assertEqual(
            self.client.delete(f"{CATEGORY_LIST_URL}{category.id}/").status_code, 405
        )

    def test_admin_cannot_create_update_or_delete(self):
        admin = User.objects.create_superuser(
            username="admin", email="a@example.com", password="pw"
        )
        self.client.force_authenticate(admin)
        category = Category.objects.first()

        self.assertEqual(
            self.client.post(
                CATEGORY_LIST_URL, {"name": "Toys", "slug": "toys"}
            ).status_code,
            405,
        )
        self.assertEqual(
            self.client.patch(
                f"{CATEGORY_LIST_URL}{category.id}/", {"name": "Toys"}
            ).status_code,
            405,
        )
        self.assertEqual(
            self.client.delete(f"{CATEGORY_LIST_URL}{category.id}/").status_code, 405
        )


@override_settings(MEDIA_ROOT=MEDIA_ROOT)
class ProductReadTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.category = Category.objects.get(slug="groceries")
        cls.other_category = Category.objects.get(slug="sports")
        cls.seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )

    def make_product(self, **kwargs):
        fields = {
            "seller": self.seller,
            "category": self.category,
            "name": "Product",
            "price": Decimal("10.00"),
            "stock": 5,
        }
        fields.update(kwargs)
        return Product.objects.create(**fields)

    def test_anonymous_list_is_paginated(self):
        for index in range(25):
            self.make_product(name=f"Product {index}")

        response = self.client.get(PRODUCT_LIST_URL)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(set(response.data), {"count", "next", "previous", "results"})
        self.assertEqual(response.data["count"], 25)
        self.assertEqual(len(response.data["results"]), 20)
        self.assertIsNotNone(response.data["next"])
        self.assertEqual(set(response.data["results"][0]), PRODUCT_FIELDS)

    def test_list_is_newest_first(self):
        oldest = self.make_product(name="Oldest")
        middle = self.make_product(name="Middle")
        newest = self.make_product(name="Newest")

        response = self.client.get(PRODUCT_LIST_URL)

        self.assertEqual(
            [row["id"] for row in response.data["results"]],
            [newest.id, middle.id, oldest.id],
        )

    def test_second_page_works(self):
        for index in range(25):
            self.make_product(name=f"Product {index}")

        response = self.client.get(PRODUCT_LIST_URL, {"page": 2})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data["results"]), 5)
        self.assertIsNone(response.data["next"])

    def test_filter_by_category_slug(self):
        kept = self.make_product(name="Rice")
        self.make_product(name="Football", category=self.other_category)

        response = self.client.get(PRODUCT_LIST_URL, {"category": "groceries"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["id"] for row in response.data["results"]], [kept.id])

    def test_unknown_category_slug_returns_empty_page(self):
        self.make_product(name="Rice")

        response = self.client.get(PRODUCT_LIST_URL, {"category": "nope"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 0)
        self.assertEqual(response.data["results"], [])

    def test_filter_by_multiple_category_slugs(self):
        rice = self.make_product(name="Rice")
        ball = self.make_product(name="Football", category=self.other_category)
        self.make_product(name="Shirt", category=Category.objects.get(slug="fashion"))

        response = self.client.get(PRODUCT_LIST_URL, {"category": "groceries,,sports,"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [row["id"] for row in response.data["results"]], [ball.id, rice.id]
        )

    def test_price_range_bounds_are_inclusive(self):
        self.make_product(name="Cheap", price=Decimal("5.00"))
        mid = self.make_product(name="Mid", price=Decimal("10.00"))
        high = self.make_product(name="High", price=Decimal("20.00"))

        response = self.client.get(
            PRODUCT_LIST_URL, {"min_price": "10", "max_price": "20.00"}
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            sorted(row["id"] for row in response.data["results"]),
            sorted([mid.id, high.id]),
        )

    def test_blank_or_unparseable_price_bounds_are_ignored(self):
        product = self.make_product(name="Rice")

        for value in ("abc", "", "nan", "Infinity"):
            with self.subTest(value=value):
                response = self.client.get(PRODUCT_LIST_URL, {"min_price": value})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(
                    [row["id"] for row in response.data["results"]], [product.id]
                )

    def test_extreme_price_bounds_do_not_error(self):
        product = self.make_product(name="Rice")

        cases = (
            ("min_price", "1e1000000", []),
            ("max_price", "1e1000000", [product.id]),
            ("min_price", "-1e1000000", [product.id]),
        )
        for name, value, expected in cases:
            with self.subTest(name=name, value=value):
                response = self.client.get(PRODUCT_LIST_URL, {name: value})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(
                    [row["id"] for row in response.data["results"]], expected
                )

    def test_in_stock_filter(self):
        available = self.make_product(name="Rice", stock=2)
        self.make_product(name="Sold out", stock=0)

        for value in ("true", "TRUE", "1"):
            with self.subTest(value=value):
                response = self.client.get(PRODUCT_LIST_URL, {"in_stock": value})
                self.assertEqual(
                    [row["id"] for row in response.data["results"]], [available.id]
                )

        response = self.client.get(PRODUCT_LIST_URL, {"in_stock": "false"})
        self.assertEqual(response.data["count"], 2)

    def test_filter_by_seller_username(self):
        other_seller = User.objects.create_user(
            username="other", password="pw", is_seller=True
        )
        kept = self.make_product(name="Rice")
        self.make_product(name="Football", seller=other_seller)

        response = self.client.get(PRODUCT_LIST_URL, {"seller": "seller"})
        unknown = self.client.get(PRODUCT_LIST_URL, {"seller": "nobody"})

        self.assertEqual([row["id"] for row in response.data["results"]], [kept.id])
        self.assertEqual(unknown.data["count"], 0)

    def test_ordering_by_price_and_name(self):
        alpha = self.make_product(name="Alpha", price=Decimal("20.00"))
        beta = self.make_product(name="Beta", price=Decimal("5.00"))
        gamma = self.make_product(name="Gamma", price=Decimal("10.00"))

        def ids(**params):
            response = self.client.get(PRODUCT_LIST_URL, params)
            self.assertEqual(response.status_code, 200)
            return [row["id"] for row in response.data["results"]]

        self.assertEqual(ids(ordering="price"), [beta.id, gamma.id, alpha.id])
        self.assertEqual(ids(ordering="-price"), [alpha.id, gamma.id, beta.id])
        self.assertEqual(ids(ordering="name"), [alpha.id, beta.id, gamma.id])
        self.assertEqual(ids(ordering="-name"), [gamma.id, beta.id, alpha.id])

    def test_invalid_ordering_falls_back_to_newest_first(self):
        oldest = self.make_product(name="Oldest")
        newest = self.make_product(name="Newest")

        response = self.client.get(PRODUCT_LIST_URL, {"ordering": "bogus"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [row["id"] for row in response.data["results"]], [newest.id, oldest.id]
        )

    def test_combined_filters_compose(self):
        other_seller = User.objects.create_user(
            username="other", password="pw", is_seller=True
        )
        kept = self.make_product(name="Organic Apples", price=Decimal("12.00"), stock=4)
        self.make_product(name="Organic Apples", price=Decimal("40.00"), stock=4)
        self.make_product(name="Organic Apples", price=Decimal("12.00"), stock=0)
        self.make_product(
            name="Organic Apples", price=Decimal("12.00"), category=self.other_category
        )
        self.make_product(
            name="Organic Apples", price=Decimal("12.00"), seller=other_seller
        )
        self.make_product(name="Bread", price=Decimal("12.00"))

        response = self.client.get(
            PRODUCT_LIST_URL,
            {
                "search": "organic",
                "category": "groceries",
                "min_price": "10",
                "max_price": "15",
                "in_stock": "true",
                "seller": "seller",
                "ordering": "price",
            },
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["id"] for row in response.data["results"]], [kept.id])

    def test_search_and_category_filters_combine(self):
        kept = self.make_product(name="Organic Apples")
        self.make_product(name="Organic Football", category=self.other_category)
        self.make_product(name="Bread")

        response = self.client.get(
            PRODUCT_LIST_URL, {"category": "groceries", "search": "organic"}
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["id"] for row in response.data["results"]], [kept.id])

    def test_search_matches_name_and_description_case_insensitively(self):
        by_name = self.make_product(name="Organic Apples")
        by_description = self.make_product(
            name="Milk", description="Fresh and ORGANIC from the farm"
        )
        self.make_product(name="Bread", description="Baked daily")

        response = self.client.get(PRODUCT_LIST_URL, {"search": "organic"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            sorted(row["id"] for row in response.data["results"]),
            sorted([by_name.id, by_description.id]),
        )

    def test_detail_is_public_and_shows_related_fields(self):
        product = self.make_product(name="Rice", description="Long grain")

        response = self.client.get(f"{PRODUCT_LIST_URL}{product.id}/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["name"], "Rice")
        self.assertEqual(response.data["category_slug"], "groceries")
        self.assertEqual(response.data["category_name"], "Groceries")
        self.assertEqual(response.data["seller"], self.seller.id)
        self.assertEqual(response.data["seller_username"], "seller")
        self.assertIsNone(response.data["image_url"])
        self.assertNotIn("image", response.data)

    def test_missing_detail_is_404(self):
        response = self.client.get(f"{PRODUCT_LIST_URL}999999/")

        self.assertEqual(response.status_code, 404)

    def test_mine_and_detail_urls_resolve(self):
        self.assertEqual(reverse("product-mine"), MINE_URL)
        self.assertEqual(reverse("product-list"), PRODUCT_LIST_URL)
        self.assertEqual(reverse("product-detail", args=[1]), f"{PRODUCT_LIST_URL}1/")


@override_settings(MEDIA_ROOT=MEDIA_ROOT)
class ProductWriteTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.category = Category.objects.get(slug="groceries")
        cls.seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )
        cls.other_seller = User.objects.create_user(
            username="other", password="pw", is_seller=True
        )
        cls.buyer = User.objects.create_user(username="buyer", password="pw")
        cls.admin = User.objects.create_superuser(
            username="admin", email="a@example.com", password="pw"
        )

    def make_product(self, seller=None, **kwargs):
        fields = {
            "seller": seller or self.seller,
            "category": self.category,
            "name": "Product",
            "price": Decimal("10.00"),
            "stock": 5,
        }
        fields.update(kwargs)
        return Product.objects.create(**fields)

    def product_data(self, **overrides):
        data = {
            "name": "Rice",
            "description": "Long grain",
            "price": "12.50",
            "stock": 7,
            "category": self.category.id,
        }
        data.update(overrides)
        return data

    def test_seller_create_sets_seller_from_caller(self):
        self.client.force_authenticate(self.seller)

        response = self.client.post(
            PRODUCT_LIST_URL,
            self.product_data(seller=self.other_seller.id),
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        product = Product.objects.get()
        self.assertEqual(product.seller, self.seller)
        self.assertEqual(product.stock, 7)
        self.assertEqual(response.data["stock"], 7)
        self.assertFalse(response.data["is_low_stock"])
        self.assertEqual(response.data["seller"], self.seller.id)
        self.assertEqual(response.data["seller_username"], "seller")
        self.assertEqual(response.data["category_slug"], "groceries")
        self.assertNotIn("image", response.data)

    def test_created_product_is_publicly_findable_by_search(self):
        self.client.force_authenticate(self.seller)
        created = self.client.post(
            PRODUCT_LIST_URL,
            self.product_data(name="Organic Apples"),
            format="json",
        )
        self.assertEqual(created.status_code, 201)

        self.client.force_authenticate(user=None)
        response = self.client.get(PRODUCT_LIST_URL, {"search": "organic"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["id"], created.data["id"])
        self.assertEqual(response.data["results"][0]["seller_username"], "seller")

    def test_seller_create_with_image(self):
        self.client.force_authenticate(self.seller)

        response = self.client.post(
            PRODUCT_LIST_URL,
            self.product_data(image=make_image()),
            format="multipart",
        )

        self.assertEqual(response.status_code, 201)
        self.assertTrue(response.data["image_url"].startswith("/media/products/"))
        self.assertTrue(Product.objects.get().image.name.startswith("products/"))

    def test_non_image_upload_is_400(self):
        self.client.force_authenticate(self.seller)
        not_an_image = SimpleUploadedFile(
            "notes.txt", b"just text", content_type="text/plain"
        )

        response = self.client.post(
            PRODUCT_LIST_URL,
            self.product_data(image=not_an_image),
            format="multipart",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("image", response.data)
        self.assertFalse(Product.objects.exists())

    def test_oversized_image_is_400(self):
        self.client.force_authenticate(self.seller)
        oversized = make_image(padding=5 * 1024 * 1024)

        response = self.client.post(
            PRODUCT_LIST_URL,
            self.product_data(image=oversized),
            format="multipart",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("image", response.data)
        self.assertFalse(Product.objects.exists())

    def test_invalid_prices_are_400(self):
        self.client.force_authenticate(self.seller)

        for price in ("0", "0.00", "-1", "abc"):
            with self.subTest(price=price):
                response = self.client.post(
                    PRODUCT_LIST_URL, self.product_data(price=price), format="json"
                )
                self.assertEqual(response.status_code, 400)
                self.assertIn("price", response.data)

    def test_negative_stock_is_400(self):
        self.client.force_authenticate(self.seller)

        response = self.client.post(
            PRODUCT_LIST_URL, self.product_data(stock=-1), format="json"
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("stock", response.data)

    def test_missing_or_invalid_category_is_400(self):
        self.client.force_authenticate(self.seller)
        data = self.product_data()
        del data["category"]

        missing = self.client.post(PRODUCT_LIST_URL, data, format="json")
        invalid = self.client.post(
            PRODUCT_LIST_URL, self.product_data(category=999999), format="json"
        )

        self.assertEqual(missing.status_code, 400)
        self.assertIn("category", missing.data)
        self.assertEqual(invalid.status_code, 400)
        self.assertIn("category", invalid.data)

    def test_buyer_cannot_create(self):
        self.client.force_authenticate(self.buyer)

        response = self.client.post(
            PRODUCT_LIST_URL, self.product_data(), format="json"
        )

        self.assertEqual(response.status_code, 403)
        self.assertFalse(Product.objects.exists())

    def test_anonymous_cannot_create(self):
        response = self.client.post(
            PRODUCT_LIST_URL, self.product_data(), format="json"
        )

        self.assertEqual(response.status_code, 401)
        self.assertFalse(Product.objects.exists())

    def test_owner_can_update_and_delete(self):
        product = self.make_product()
        self.client.force_authenticate(self.seller)

        patch = self.client.patch(
            f"{PRODUCT_LIST_URL}{product.id}/", {"price": "9.99"}, format="json"
        )

        self.assertEqual(patch.status_code, 200)
        product.refresh_from_db()
        self.assertEqual(product.price, Decimal("9.99"))

        delete = self.client.delete(f"{PRODUCT_LIST_URL}{product.id}/")

        self.assertEqual(delete.status_code, 204)
        self.assertFalse(Product.objects.filter(id=product.id).exists())

    def test_other_seller_cannot_update_or_delete(self):
        product = self.make_product()
        self.client.force_authenticate(self.other_seller)

        patch = self.client.patch(
            f"{PRODUCT_LIST_URL}{product.id}/", {"price": "1.00"}, format="json"
        )
        delete = self.client.delete(f"{PRODUCT_LIST_URL}{product.id}/")

        self.assertEqual(patch.status_code, 403)
        self.assertEqual(delete.status_code, 403)
        product.refresh_from_db()
        self.assertEqual(product.price, Decimal("10.00"))
        self.assertEqual(product.seller, self.seller)

    def test_seller_field_cannot_be_reassigned(self):
        product = self.make_product()
        self.client.force_authenticate(self.seller)

        response = self.client.patch(
            f"{PRODUCT_LIST_URL}{product.id}/",
            {"seller": self.other_seller.id},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        product.refresh_from_db()
        self.assertEqual(product.seller, self.seller)

    def test_admin_without_seller_flag_cannot_write(self):
        product = self.make_product()
        self.client.force_authenticate(self.admin)

        response = self.client.patch(
            f"{PRODUCT_LIST_URL}{product.id}/", {"price": "1.00"}, format="json"
        )

        self.assertEqual(response.status_code, 403)
        product.refresh_from_db()
        self.assertEqual(product.price, Decimal("10.00"))

    def test_seller_flag_removed_blocks_writes(self):
        product = self.make_product()
        self.client.force_authenticate(self.seller)
        self.seller.is_seller = False
        self.seller.save()

        response = self.client.patch(
            f"{PRODUCT_LIST_URL}{product.id}/", {"price": "1.00"}, format="json"
        )

        self.assertEqual(response.status_code, 403)

    def test_authenticated_non_owner_can_read_detail(self):
        product = self.make_product()
        self.client.force_authenticate(self.buyer)

        response = self.client.get(f"{PRODUCT_LIST_URL}{product.id}/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["id"], product.id)

    def test_patch_without_image_keeps_image(self):
        product = self.make_product(image=make_image())
        original_name = product.image.name
        self.client.force_authenticate(self.seller)

        response = self.client.patch(
            f"{PRODUCT_LIST_URL}{product.id}/", {"price": "11.00"}, format="json"
        )

        self.assertEqual(response.status_code, 200)
        product.refresh_from_db()
        self.assertEqual(product.image.name, original_name)
        self.assertEqual(response.data["image_url"], f"/media/{original_name}")

    def test_patch_with_null_image_clears_it(self):
        product = self.make_product(image=make_image())
        self.client.force_authenticate(self.seller)

        response = self.client.patch(
            f"{PRODUCT_LIST_URL}{product.id}/", {"image": None}, format="json"
        )

        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.data["image_url"])
        product.refresh_from_db()
        self.assertFalse(product.image)

    def test_delete_removes_product_from_list(self):
        product = self.make_product(name="Rice")
        self.client.force_authenticate(self.seller)
        self.client.delete(f"{PRODUCT_LIST_URL}{product.id}/")

        response = self.client.get(PRODUCT_LIST_URL)

        self.assertEqual(response.data["count"], 0)


@override_settings(MEDIA_ROOT=MEDIA_ROOT)
class MineEndpointTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.category = Category.objects.get(slug="groceries")
        cls.seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )
        cls.other_seller = User.objects.create_user(
            username="other", password="pw", is_seller=True
        )
        cls.buyer = User.objects.create_user(username="buyer", password="pw")

    def make_product(self, seller, name="Product", price=Decimal("10.00"), stock=1):
        return Product.objects.create(
            seller=seller,
            category=self.category,
            name=name,
            price=price,
            stock=stock,
        )

    def test_seller_sees_only_own_products_paginated(self):
        mine = self.make_product(self.seller, name="Mine")
        self.make_product(self.other_seller, name="Theirs")
        self.client.force_authenticate(self.seller)

        response = self.client.get(MINE_URL)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual([row["id"] for row in response.data["results"]], [mine.id])

    def test_mine_paginates_across_pages(self):
        first = self.make_product(self.seller, name="Product 0")
        for index in range(1, 21):
            self.make_product(self.seller, name=f"Product {index}")
        self.client.force_authenticate(self.seller)

        response = self.client.get(f"{MINE_URL}?page=2")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 21)
        self.assertEqual([row["id"] for row in response.data["results"]], [first.id])
        self.assertIsNotNone(response.data["previous"])
        self.assertIsNone(response.data["next"])

    def test_mine_search_only_returns_own_products(self):
        mine = self.make_product(self.seller, name="Basmati Rice")
        self.make_product(self.other_seller, name="Basmati Rice")
        self.make_product(self.seller, name="Red Apple")
        self.client.force_authenticate(self.seller)

        response = self.client.get(f"{MINE_URL}?search=basmati")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual([row["id"] for row in response.data["results"]], [mine.id])

    def test_mine_supports_ordering(self):
        expensive = self.make_product(
            self.seller, name="Expensive", price=Decimal("50.00")
        )
        cheap = self.make_product(self.seller, name="Cheap", price=Decimal("5.00"))
        self.make_product(self.other_seller, name="Theirs", price=Decimal("1.00"))
        self.client.force_authenticate(self.seller)

        response = self.client.get(f"{MINE_URL}?ordering=price")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [row["id"] for row in response.data["results"]], [cheap.id, expensive.id]
        )

    def test_buyer_is_403(self):
        self.client.force_authenticate(self.buyer)

        response = self.client.get(MINE_URL)

        self.assertEqual(response.status_code, 403)

    def test_anonymous_is_401(self):
        response = self.client.get(MINE_URL)

        self.assertEqual(response.status_code, 401)

    def test_mine_low_stock_filter_and_stock_ordering(self):
        healthy = self.make_product(self.seller, name="Healthy", stock=10)
        low = self.make_product(self.seller, name="Low", stock=3)
        empty = self.make_product(self.seller, name="Empty", stock=0)
        self.make_product(self.other_seller, name="Theirs", stock=0)
        self.client.force_authenticate(self.seller)

        low_stock = self.client.get(f"{MINE_URL}?low_stock=true")
        ordered = self.client.get(f"{MINE_URL}?ordering=stock")

        self.assertEqual(low_stock.status_code, 200)
        self.assertEqual(
            sorted(row["id"] for row in low_stock.data["results"]),
            sorted([low.id, empty.id]),
        )
        self.assertEqual(
            [row["id"] for row in ordered.data["results"]],
            [empty.id, low.id, healthy.id],
        )


@override_settings(MEDIA_ROOT=MEDIA_ROOT)
class StockActionTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.category = Category.objects.get(slug="groceries")
        cls.seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )
        cls.other_seller = User.objects.create_user(
            username="other", password="pw", is_seller=True
        )
        cls.buyer = User.objects.create_user(username="buyer", password="pw")
        cls.admin = User.objects.create_superuser(
            username="admin", email="a@example.com", password="pw"
        )

    def make_product(self, stock=10, **kwargs):
        fields = {
            "seller": self.seller,
            "category": self.category,
            "name": "Product",
            "price": Decimal("10.00"),
            "stock": stock,
        }
        fields.update(kwargs)
        return Product.objects.create(**fields)

    def stock_url(self, product):
        return f"{PRODUCT_LIST_URL}{product.id}/stock/"

    def test_owner_sets_stock_and_gets_low_stock_flag(self):
        product = self.make_product(stock=10)
        self.client.force_authenticate(self.seller)

        response = self.client.post(
            self.stock_url(product), {"stock": 3}, format="json"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(set(response.data), PRODUCT_FIELDS)
        self.assertEqual(response.data["stock"], 3)
        self.assertTrue(response.data["is_low_stock"])
        product.refresh_from_db()
        self.assertEqual(product.stock, 3)

    def test_low_stock_boundary_includes_zero_and_five(self):
        product = self.make_product()
        self.client.force_authenticate(self.seller)

        for stock, expected in ((0, True), (5, True), (6, False), (12, False)):
            with self.subTest(stock=stock):
                response = self.client.post(
                    self.stock_url(product), {"stock": stock}, format="json"
                )
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.data["stock"], stock)
                self.assertIs(response.data["is_low_stock"], expected)

    def test_invalid_stock_values_are_400(self):
        product = self.make_product(stock=10)
        self.client.force_authenticate(self.seller)

        for stock in (-1, "abc", 1.5, 2_147_483_648):
            with self.subTest(stock=stock):
                response = self.client.post(
                    self.stock_url(product), {"stock": stock}, format="json"
                )
                self.assertEqual(response.status_code, 400)
                self.assertIn("stock", response.data)
        product.refresh_from_db()
        self.assertEqual(product.stock, 10)

    def test_missing_stock_is_400(self):
        product = self.make_product(stock=10)
        self.client.force_authenticate(self.seller)

        response = self.client.post(self.stock_url(product), {}, format="json")

        self.assertEqual(response.status_code, 400)
        self.assertIn("stock", response.data)
        product.refresh_from_db()
        self.assertEqual(product.stock, 10)

    def test_anonymous_is_401(self):
        product = self.make_product(stock=10)

        response = self.client.post(
            self.stock_url(product), {"stock": 2}, format="json"
        )

        self.assertEqual(response.status_code, 401)
        product.refresh_from_db()
        self.assertEqual(product.stock, 10)

    def test_buyer_is_403(self):
        product = self.make_product(stock=10)
        self.client.force_authenticate(self.buyer)

        response = self.client.post(
            self.stock_url(product), {"stock": 2}, format="json"
        )

        self.assertEqual(response.status_code, 403)
        product.refresh_from_db()
        self.assertEqual(product.stock, 10)

    def test_admin_without_seller_flag_is_403(self):
        product = self.make_product(stock=10)
        self.client.force_authenticate(self.admin)

        response = self.client.post(
            self.stock_url(product), {"stock": 2}, format="json"
        )

        self.assertEqual(response.status_code, 403)

    def test_other_seller_and_unknown_product_are_404(self):
        product = self.make_product(stock=10)
        self.client.force_authenticate(self.other_seller)

        other = self.client.post(self.stock_url(product), {"stock": 2}, format="json")
        self.client.force_authenticate(self.seller)
        unknown = self.client.post(
            f"{PRODUCT_LIST_URL}999999/stock/", {"stock": 2}, format="json"
        )

        self.assertEqual(other.status_code, 404)
        self.assertEqual(unknown.status_code, 404)
        product.refresh_from_db()
        self.assertEqual(product.stock, 10)

    def test_patch_cannot_change_stock(self):
        product = self.make_product(stock=10)
        self.client.force_authenticate(self.seller)

        response = self.client.patch(
            f"{PRODUCT_LIST_URL}{product.id}/",
            {"price": "9.99", "stock": 0},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["stock"], 10)
        product.refresh_from_db()
        self.assertEqual(product.price, Decimal("9.99"))
        self.assertEqual(product.stock, 10)

    def test_public_list_low_stock_filter(self):
        healthy = self.make_product(name="Healthy", stock=6)
        at_threshold = self.make_product(name="At threshold", stock=5)
        empty = self.make_product(name="Empty", stock=0)

        for value in ("true", "TRUE", "1"):
            response = self.client.get(PRODUCT_LIST_URL, {"low_stock": value})
            self.assertEqual(
                sorted(row["id"] for row in response.data["results"]),
                sorted([at_threshold.id, empty.id]),
            )
        ignored = self.client.get(PRODUCT_LIST_URL, {"low_stock": "nope"})
        self.assertEqual(ignored.data["count"], 3)
        self.assertIn(healthy.id, {row["id"] for row in ignored.data["results"]})

    def test_public_list_can_order_by_stock(self):
        high = self.make_product(name="High", stock=10)
        low = self.make_product(name="Low", stock=2)
        mid = self.make_product(name="Mid", stock=5)

        ascending = self.client.get(PRODUCT_LIST_URL, {"ordering": "stock"})
        descending = self.client.get(PRODUCT_LIST_URL, {"ordering": "-stock"})

        self.assertEqual(
            [row["id"] for row in ascending.data["results"]],
            [low.id, mid.id, high.id],
        )
        self.assertEqual(
            [row["id"] for row in descending.data["results"]],
            [high.id, mid.id, low.id],
        )


SHIPPING = {
    "shipping_name": "Asha Rao",
    "shipping_phone": "9999999999",
    "shipping_address": "12 Market Road, Pune",
}


class StockConcurrencyTests(TransactionTestCase):
    def setUp(self):
        DeliveryFeeConfig.objects.create(
            delivery_fee=Decimal("40.00"), free_delivery_above=Decimal("500.00")
        )
        self.category = Category.objects.create(name="Mugs", slug="mugs")
        self.seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )
        self.buyer = User.objects.create_user(username="buyer", password="pw")

    def run_concurrently(self, tasks):
        results = {}

        def run(name, fn):
            try:
                results[name] = fn()
            except OutOfStock:
                results[name] = "out_of_stock"
            except DatabaseError as error:  # a deadlock would surface here
                results[name] = f"error:{type(error).__name__}"
            finally:
                connection.close()

        threads = [threading.Thread(target=run, args=(name, fn)) for name, fn in tasks]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        return results

    def test_zeroing_stock_while_buying_the_last_item_never_oversells(self):
        product = Product.objects.create(
            seller=self.seller,
            category=self.category,
            name="Mug",
            price=Decimal("100.00"),
            stock=1,
        )

        def buy():
            place_order(buyer=self.buyer, items={product.id: 1}, shipping=SHIPPING)
            return "ok"

        def zero_stock():
            set_product_stock(seller_id=self.seller.id, product_id=product.id, stock=0)
            return "ok"

        results = self.run_concurrently([("buy", buy), ("seller", zero_stock)])

        product.refresh_from_db()
        self.assertEqual(results["seller"], "ok")
        self.assertIn(results["buy"], ("ok", "out_of_stock"))
        self.assertEqual(product.stock, 0)
        expected_orders = 1 if results["buy"] == "ok" else 0
        self.assertEqual(Order.objects.count(), expected_orders)
        self.assertEqual(OrderItem.objects.count(), expected_orders)

    def test_seller_restock_and_buyer_purchase_do_not_lose_a_decrement(self):
        product = Product.objects.create(
            seller=self.seller,
            category=self.category,
            name="Mug",
            price=Decimal("100.00"),
            stock=10,
        )

        def buy():
            place_order(buyer=self.buyer, items={product.id: 3}, shipping=SHIPPING)
            return "ok"

        def restock():
            set_product_stock(seller_id=self.seller.id, product_id=product.id, stock=20)
            return "ok"

        results = self.run_concurrently([("buy", buy), ("seller", restock)])

        product.refresh_from_db()
        self.assertEqual(results, {"buy": "ok", "seller": "ok"})
        self.assertIn(product.stock, (17, 20))
        self.assertGreaterEqual(product.stock, 0)
        self.assertEqual(Order.objects.count(), 1)
        self.assertEqual(OrderItem.objects.get().quantity, 3)


@override_settings(MEDIA_ROOT=MEDIA_ROOT)
class SameOriginEnforcementTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.category = Category.objects.get(slug="groceries")
        cls.seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )

    def setUp(self):
        self.client.force_authenticate(self.seller)

    def make_product(self):
        return Product.objects.create(
            seller=self.seller,
            category=self.category,
            name="Rice",
            price=Decimal("10.00"),
            stock=5,
        )

    def product_data(self, **overrides):
        data = {
            "name": "Rice",
            "description": "Long grain",
            "price": "12.50",
            "stock": 7,
            "category": self.category.id,
        }
        data.update(overrides)
        return data

    def test_cross_site_create_is_403_and_creates_nothing(self):
        response = self.client.post(
            PRODUCT_LIST_URL,
            self.product_data(),
            format="json",
            HTTP_ORIGIN="http://evil.example",
        )

        self.assertEqual(response.status_code, 403)
        self.assertFalse(Product.objects.exists())

    def test_cross_site_patch_is_403_and_keeps_product(self):
        product = self.make_product()

        response = self.client.patch(
            f"{PRODUCT_LIST_URL}{product.id}/",
            {"price": "1.00"},
            format="json",
            HTTP_ORIGIN="http://evil.example",
        )

        self.assertEqual(response.status_code, 403)
        product.refresh_from_db()
        self.assertEqual(product.price, Decimal("10.00"))

    def test_cross_site_delete_is_403_and_keeps_product(self):
        product = self.make_product()

        response = self.client.delete(
            f"{PRODUCT_LIST_URL}{product.id}/",
            HTTP_ORIGIN="http://evil.example",
        )

        self.assertEqual(response.status_code, 403)
        self.assertTrue(Product.objects.filter(pk=product.pk).exists())

    def test_cross_site_stock_update_is_403_and_keeps_stock(self):
        product = self.make_product()

        response = self.client.post(
            f"{PRODUCT_LIST_URL}{product.id}/stock/",
            {"stock": 1},
            format="json",
            HTTP_ORIGIN="http://evil.example",
        )

        self.assertEqual(response.status_code, 403)
        product.refresh_from_db()
        self.assertEqual(product.stock, 5)

    def test_same_origin_writes_succeed(self):
        created = self.client.post(
            PRODUCT_LIST_URL,
            self.product_data(),
            format="json",
            HTTP_ORIGIN="http://localhost",
        )
        self.assertEqual(created.status_code, 201)
        product_id = created.data["id"]

        patched = self.client.patch(
            f"{PRODUCT_LIST_URL}{product_id}/",
            {"price": "13.00"},
            format="json",
            HTTP_ORIGIN="http://localhost",
        )
        stock = self.client.post(
            f"{PRODUCT_LIST_URL}{product_id}/stock/",
            {"stock": 2},
            format="json",
            HTTP_ORIGIN="http://localhost",
        )
        deleted = self.client.delete(
            f"{PRODUCT_LIST_URL}{product_id}/",
            HTTP_ORIGIN="http://localhost",
        )

        self.assertEqual(patched.status_code, 200)
        self.assertEqual(patched.data["price"], "13.00")
        self.assertEqual(stock.status_code, 200)
        self.assertEqual(stock.data["stock"], 2)
        self.assertEqual(deleted.status_code, 204)
        self.assertFalse(Product.objects.filter(pk=product_id).exists())

    def test_public_reads_allow_foreign_origin(self):
        product = self.make_product()
        self.client.force_authenticate(user=None)

        listed = self.client.get(PRODUCT_LIST_URL, HTTP_ORIGIN="http://evil.example")
        detail = self.client.get(
            f"{PRODUCT_LIST_URL}{product.id}/", HTTP_ORIGIN="http://evil.example"
        )

        self.assertEqual(listed.status_code, 200)
        self.assertEqual(listed.data["count"], 1)
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.data["id"], product.id)


@override_settings(MEDIA_ROOT=MEDIA_ROOT)
class ImageFilenameTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.category = Category.objects.get(slug="groceries")
        cls.seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )

    def setUp(self):
        self.client.force_authenticate(self.seller)

    def upload(self, image):
        return self.client.post(
            PRODUCT_LIST_URL,
            {
                "name": "Rice",
                "description": "Long grain",
                "price": "12.50",
                "stock": 7,
                "category": self.category.id,
                "image": image,
            },
            format="multipart",
        )

    def stored_name(self, response):
        self.assertEqual(response.status_code, 201)
        product = Product.objects.get(pk=response.data["id"])
        return product.image.name

    def test_png_content_named_jpg_is_stored_as_png_uuid(self):
        response = self.upload(make_image(name="My Photo.JPG"))

        name = self.stored_name(response)
        self.assertRegex(name, r"^products/[0-9a-f]{32}\.png$")
        self.assertEqual(response.data["image_url"], f"/media/{name}")
        self.assertTrue(os.path.exists(os.path.join(MEDIA_ROOT, name)))

    def test_path_like_client_name_is_ignored(self):
        response = self.upload(make_image(name="../../x.png"))

        name = self.stored_name(response)
        self.assertRegex(name, r"^products/[0-9a-f]{32}\.png$")
        self.assertNotIn("..", name)
        self.assertNotIn("x.png", name)

    def test_png_bytes_named_jpg_are_stored_as_png(self):
        name = self.stored_name(self.upload(make_image(name="photo.jpg")))

        self.assertRegex(name, r"^products/[0-9a-f]{32}\.png$")

    def test_jpeg_upload_is_stored_as_jpg(self):
        response = self.upload(make_image_with_format("photo.jpg", "JPEG"))

        name = self.stored_name(response)
        self.assertRegex(name, r"^products/[0-9a-f]{32}\.jpg$")

    def test_gif_upload_is_stored_as_gif(self):
        response = self.upload(make_image_with_format("photo.gif", "GIF"))

        name = self.stored_name(response)
        self.assertRegex(name, r"^products/[0-9a-f]{32}\.gif$")

    def test_webp_upload_is_stored_as_webp(self):
        try:
            image = make_image_with_format("photo.webp", "WEBP")
        except (KeyError, OSError) as error:  # Pillow built without WEBP support
            self.skipTest(f"WEBP encoding unavailable: {error}")

        name = self.stored_name(self.upload(image))

        self.assertRegex(name, r"^products/[0-9a-f]{32}\.webp$")

    def test_two_uploads_get_different_stored_names(self):
        first = self.upload(make_image())
        second = self.upload(make_image())

        first_name = self.stored_name(first)
        second_name = self.stored_name(second)

        self.assertRegex(first_name, r"^products/[0-9a-f]{32}\.png$")
        self.assertRegex(second_name, r"^products/[0-9a-f]{32}\.png$")
        self.assertNotEqual(first_name, second_name)


@override_settings(MEDIA_ROOT=MEDIA_ROOT)
class OrphanedImageCleanupTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.category = Category.objects.get(slug="groceries")
        cls.seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )

    def make_product_with_image(self):
        self.client.force_authenticate(self.seller)
        response = self.client.post(
            PRODUCT_LIST_URL,
            {
                "name": "Rice",
                "description": "Long grain",
                "price": "12.50",
                "stock": 7,
                "category": self.category.id,
                "image": make_image(),
            },
            format="multipart",
        )
        self.assertEqual(response.status_code, 201)
        product = Product.objects.get(pk=response.data["id"])
        return product, product.image.name

    def image_path(self, name):
        return os.path.join(MEDIA_ROOT, name)

    def test_api_delete_removes_stored_image(self):
        product, name = self.make_product_with_image()
        self.assertTrue(os.path.exists(self.image_path(name)))

        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.delete(f"{PRODUCT_LIST_URL}{product.id}/")

        self.assertEqual(response.status_code, 204)
        self.assertFalse(Product.objects.filter(pk=product.id).exists())
        self.assertFalse(os.path.exists(self.image_path(name)))

    def test_patch_replacing_image_removes_old_file(self):
        product, old_name = self.make_product_with_image()

        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.patch(
                f"{PRODUCT_LIST_URL}{product.id}/",
                {"image": make_image()},
                format="multipart",
            )

        self.assertEqual(response.status_code, 200)
        product.refresh_from_db()
        new_name = product.image.name
        self.assertNotEqual(new_name, old_name)
        self.assertRegex(new_name, r"^products/[0-9a-f]{32}\.png$")
        self.assertFalse(os.path.exists(self.image_path(old_name)))
        self.assertTrue(os.path.exists(self.image_path(new_name)))

    def test_patch_null_image_removes_old_file(self):
        product, old_name = self.make_product_with_image()

        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.patch(
                f"{PRODUCT_LIST_URL}{product.id}/",
                {"image": None},
                format="json",
            )

        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.data["image_url"])
        product.refresh_from_db()
        self.assertFalse(product.image)
        self.assertFalse(os.path.exists(self.image_path(old_name)))

    def test_patch_without_image_keeps_file(self):
        product, name = self.make_product_with_image()

        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.patch(
                f"{PRODUCT_LIST_URL}{product.id}/",
                {"price": "13.00"},
                format="json",
            )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(os.path.exists(self.image_path(name)))

    def test_queryset_delete_removes_file(self):
        product, name = self.make_product_with_image()

        with self.captureOnCommitCallbacks(execute=True):
            Product.objects.filter(pk=product.pk).delete()

        self.assertFalse(Product.objects.filter(pk=product.pk).exists())
        self.assertFalse(os.path.exists(self.image_path(name)))

    def test_deleting_seller_cascades_and_removes_file(self):
        product, name = self.make_product_with_image()

        with self.captureOnCommitCallbacks(execute=True):
            self.seller.delete()

        self.assertFalse(Product.objects.filter(pk=product.pk).exists())
        self.assertFalse(os.path.exists(self.image_path(name)))

    def test_deleting_product_with_missing_file_is_204(self):
        product, name = self.make_product_with_image()
        os.remove(self.image_path(name))

        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.delete(f"{PRODUCT_LIST_URL}{product.id}/")

        self.assertEqual(response.status_code, 204)
        self.assertFalse(Product.objects.filter(pk=product.id).exists())

    def test_save_update_fields_keeps_file(self):
        product, name = self.make_product_with_image()

        with self.captureOnCommitCallbacks(execute=True):
            product.price = Decimal("20.00")
            product.save(update_fields=["price"])

        self.assertTrue(os.path.exists(self.image_path(name)))
        product.refresh_from_db()
        self.assertEqual(product.image.name, name)

    def test_rolled_back_delete_keeps_file(self):
        product, name = self.make_product_with_image()
        pk = product.pk

        with (
            self.captureOnCommitCallbacks(execute=True),
            self.assertRaises(RuntimeError),
            transaction.atomic(),
        ):
            product.delete()
            raise RuntimeError("rollback")

        self.assertTrue(Product.objects.filter(pk=pk).exists())
        self.assertTrue(os.path.exists(self.image_path(name)))


@override_settings(MEDIA_ROOT=MEDIA_ROOT)
class DescriptionLimitTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.category = Category.objects.get(slug="groceries")
        cls.seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )

    def setUp(self):
        self.client.force_authenticate(self.seller)

    def product_data(self, **overrides):
        data = {
            "name": "Rice",
            "description": "Long grain",
            "price": "12.50",
            "stock": 7,
            "category": self.category.id,
        }
        data.update(overrides)
        return data

    def make_product(self, description="Original"):
        return Product.objects.create(
            seller=self.seller,
            category=self.category,
            name="Rice",
            description=description,
            price=Decimal("10.00"),
            stock=3,
        )

    def test_create_accepts_description_at_cap(self):
        description = "x" * 2000

        response = self.client.post(
            PRODUCT_LIST_URL,
            self.product_data(description=description),
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["description"], description)
        self.assertEqual(Product.objects.get().description, description)

    def test_create_over_cap_is_400_and_creates_nothing(self):
        response = self.client.post(
            PRODUCT_LIST_URL,
            self.product_data(description="x" * 2001),
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("description", response.data)
        self.assertFalse(Product.objects.exists())

    def test_patch_over_cap_is_400_and_keeps_old_description(self):
        product = self.make_product(description="Original")

        response = self.client.patch(
            f"{PRODUCT_LIST_URL}{product.id}/",
            {"description": "x" * 2001},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("description", response.data)
        product.refresh_from_db()
        self.assertEqual(product.description, "Original")

    def test_empty_description_is_accepted(self):
        created = self.client.post(
            PRODUCT_LIST_URL,
            self.product_data(description=""),
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.data["description"], "")

        product = self.make_product(description="Original")
        patched = self.client.patch(
            f"{PRODUCT_LIST_URL}{product.id}/",
            {"description": ""},
            format="json",
        )

        self.assertEqual(patched.status_code, 200)
        self.assertEqual(patched.data["description"], "")
        product.refresh_from_db()
        self.assertEqual(product.description, "")


class CatalogAdminTests(TestCase):
    def setUp(self):
        self.admin_user = User.objects.create_superuser(
            username="catalog_admin", email="admin@example.com", password="pw"
        )
        self.seller = User.objects.create_user(
            username="catalog_seller", password="pw", is_seller=True
        )
        self.category = Category.objects.create(name="Mugs", slug="mugs")
        self.product = Product.objects.create(
            seller=self.seller,
            category=self.category,
            name="Blue Mug",
            price=Decimal("100.00"),
            stock=3,
        )
        self.client.force_login(self.admin_user)

    def add_viewer(self, codenames):
        viewer = User.objects.create_user(
            username="catalog_viewer", password="pw", is_staff=True
        )
        for codename in codenames:
            viewer.user_permissions.add(
                Permission.objects.get(
                    content_type__app_label="catalog", codename=codename
                )
            )
        return viewer

    def test_product_changelist_actions_and_count(self):
        Product.objects.create(
            seller=self.seller,
            category=self.category,
            name="Red Mug",
            price=Decimal("50.00"),
            stock=10,
        )
        url = reverse("admin:catalog_product_changelist")

        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)
        self.assertNotContains(response, "<h1>Select product to change</h1>")
        self.assertContains(response, 'class="products-changelist"')
        self.assertContains(response, 'class="product-result-count"')
        self.assertContains(response, "Total Products: 2")
        self.assertContains(response, 'class="product-action-group"')
        self.assertContains(response, 'aria-label="Edit product"')
        self.assertContains(response, 'aria-label="Delete product"')
        self.assertContains(response, 'class="product-action product-action-edit"')
        self.assertContains(response, 'class="product-action product-action-delete"')
        self.assertContains(
            response,
            reverse("admin:catalog_product_change", args=(self.product.pk,)),
        )
        self.assertContains(
            response,
            reverse("admin:catalog_product_delete", args=(self.product.pk,)),
        )
        self.assertNotContains(response, 'name="action"')
        self.assertIsNone(admin.site._registry[Product].list_display_links)
        content = response.content.decode()
        self.assertContains(response, '<table id="result_list">')
        self.assertNotContains(response, "No results found.")
        self.assertLess(
            content.index('class="product-result-count"'),
            content.index('<table id="result_list">'),
        )
        self.assertContains(response, "Total Products: 2")
        for text in ("Blue Mug", "Red Mug", "catalog_seller", "Mugs", "100.00", "3"):
            self.assertContains(response, text)
        self.assertEqual(response.context["cl"].result_count, 2)

    def test_category_changelist_actions_and_count(self):
        Category.objects.create(name="Plates", slug="plates")
        expected_count = Category.objects.count()
        url = reverse("admin:catalog_category_changelist")

        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)
        self.assertNotContains(response, "<h1>Select category to change</h1>")
        self.assertContains(response, 'class="categories-changelist"')
        self.assertContains(response, 'class="category-result-count"')
        self.assertContains(response, f"Total Categories: {expected_count}")
        self.assertContains(response, 'class="category-action-group"')
        self.assertContains(response, 'aria-label="Edit category"')
        self.assertContains(response, 'aria-label="Delete category"')
        self.assertContains(response, 'class="category-action category-action-edit"')
        self.assertContains(response, 'class="category-action category-action-delete"')
        self.assertContains(
            response,
            reverse("admin:catalog_category_change", args=(self.category.pk,)),
        )
        self.assertContains(
            response,
            reverse("admin:catalog_category_delete", args=(self.category.pk,)),
        )
        self.assertNotContains(response, 'name="action"')
        self.assertIsNone(admin.site._registry[Category].list_display_links)
        content = response.content.decode()
        self.assertLess(
            content.index('class="category-result-count"'),
            content.index('<table id="result_list">'),
        )
        for text in ("Mugs", "Plates", "mugs", "plates"):
            self.assertContains(response, text)
        self.assertEqual(response.context["cl"].result_count, expected_count)

    def test_view_only_user_does_not_see_product_action_buttons(self):
        viewer = self.add_viewer(["view_product"])
        self.client.force_login(viewer)

        response = self.client.get(reverse("admin:catalog_product_changelist"))

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Total Products: 1")
        self.assertNotContains(response, 'aria-label="Edit product"')
        self.assertNotContains(response, 'aria-label="Delete product"')
        self.assertNotContains(response, 'class="product-action product-action-edit"')
        self.assertNotContains(response, 'class="product-action product-action-delete"')

    def test_view_only_user_does_not_see_category_action_buttons(self):
        viewer = self.add_viewer(["view_category"])
        self.client.force_login(viewer)

        response = self.client.get(reverse("admin:catalog_category_changelist"))

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, f"Total Categories: {Category.objects.count()}")
        self.assertNotContains(response, 'aria-label="Edit category"')
        self.assertNotContains(response, 'aria-label="Delete category"')
        self.assertNotContains(response, 'class="category-action category-action-edit"')
        self.assertNotContains(
            response, 'class="category-action category-action-delete"'
        )

    def test_change_without_delete_shows_only_edit_action(self):
        viewer = self.add_viewer(["view_product", "change_product"])
        self.client.force_login(viewer)

        response = self.client.get(reverse("admin:catalog_product_changelist"))

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'class="product-action product-action-edit"')
        self.assertNotContains(response, 'aria-label="Delete product"')
        self.assertNotContains(response, 'class="product-action product-action-delete"')

    def select_html(self, response, name):
        content = response.content.decode()
        match = re.search(
            rf'<select name="{re.escape(name)}"[^>]*>.*?</select>',
            content,
            re.DOTALL,
        )
        self.assertIsNotNone(match, f"select {name} not found")
        return match.group(0)

    def options(self, response, name):
        return re.findall(
            r'<option value="(\d+)"( selected)?>([^<]*)</option>',
            self.select_html(response, name),
        )

    def test_product_changelist_renders_filter_form_before_add_button(self):
        response = self.client.get(reverse("admin:catalog_product_changelist"))

        self.assertEqual(response.status_code, 200)
        content = response.content.decode()
        self.assertContains(response, 'name="seller__id__exact"')
        self.assertContains(response, 'name="category__id__exact"')
        self.assertContains(response, "Filter products by seller")
        self.assertContains(response, "Filter products by category")
        self.assertContains(response, "All sellers")
        self.assertContains(response, "All categories")
        self.assertContains(response, 'class="product-filters"')
        tools_index = content.index('class="object-tools"')
        filters_index = content.index('class="product-filters"')
        seller_index = content.index('name="seller__id__exact"')
        category_index = content.index('name="category__id__exact"')
        add_index = content.index(reverse("admin:catalog_product_add"))
        self.assertLess(tools_index, filters_index)
        self.assertLess(filters_index, seller_index)
        self.assertLess(seller_index, category_index)
        self.assertLess(category_index, add_index)

    def test_seller_filter_lists_only_sellers_ordered_by_username(self):
        first_seller = User.objects.create_user(
            username="aaa_seller", password="pw", is_seller=True
        )
        later_seller = User.objects.create_user(
            username="zzz_seller", password="pw", is_seller=True
        )
        buyer = User.objects.create_user(username="catalog_buyer", password="pw")
        Product.objects.create(
            seller=buyer,
            category=self.category,
            name="Buyer Product",
            price=Decimal("5.00"),
            stock=1,
        )

        response = self.client.get(reverse("admin:catalog_product_changelist"))

        self.assertEqual(response.status_code, 200)
        options = self.options(response, "seller__id__exact")
        self.assertEqual(
            [value for value, _, _ in options],
            [str(first_seller.pk), str(self.seller.pk), str(later_seller.pk)],
        )
        self.assertEqual(
            [label for _, _, label in options],
            ["aaa_seller", "catalog_seller", "zzz_seller"],
        )
        self.assertNotIn(str(buyer.pk), [value for value, _, _ in options])
        self.assertNotIn(str(self.admin_user.pk), [value for value, _, _ in options])
        self.assertNotIn("catalog_buyer", [label for _, _, label in options])
        self.assertIn(
            '<option value="">All sellers</option>',
            self.select_html(response, "seller__id__exact"),
        )

    def test_product_changelist_filters_by_seller(self):
        other_seller = User.objects.create_user(
            username="other_seller", password="pw", is_seller=True
        )
        other_product = Product.objects.create(
            seller=other_seller,
            category=self.category,
            name="Other Mug",
            price=Decimal("10.00"),
            stock=1,
        )

        response = self.client.get(
            reverse("admin:catalog_product_changelist"),
            {"seller__id__exact": self.seller.pk},
        )

        self.assertEqual(response.status_code, 200)
        self.assertNotIn("Location", response)
        results = [product.pk for product in response.context["cl"].result_list]
        self.assertEqual(results, [self.product.pk])
        self.assertNotIn(other_product.pk, results)

    def test_product_changelist_filters_by_category(self):
        plates = Category.objects.create(name="Plates", slug="plates")
        plate = Product.objects.create(
            seller=self.seller,
            category=plates,
            name="White Plate",
            price=Decimal("20.00"),
            stock=2,
        )

        response = self.client.get(
            reverse("admin:catalog_product_changelist"),
            {"category__id__exact": plates.pk},
        )

        self.assertEqual(response.status_code, 200)
        self.assertNotIn("Location", response)
        results = [product.pk for product in response.context["cl"].result_list]
        self.assertEqual(results, [plate.pk])

    def test_product_changelist_combines_seller_and_category_filters(self):
        plates = Category.objects.create(name="Plates", slug="plates")
        other_seller = User.objects.create_user(
            username="other_seller", password="pw", is_seller=True
        )
        seller_plate = Product.objects.create(
            seller=self.seller,
            category=plates,
            name="Seller Plate",
            price=Decimal("20.00"),
            stock=2,
        )
        other_mug = Product.objects.create(
            seller=other_seller,
            category=self.category,
            name="Other Mug",
            price=Decimal("10.00"),
            stock=1,
        )
        url = reverse("admin:catalog_product_changelist")

        def result_ids(params):
            response = self.client.get(url, params)
            self.assertEqual(response.status_code, 200)
            return [product.pk for product in response.context["cl"].result_list]

        self.assertEqual(
            result_ids(
                {
                    "seller__id__exact": self.seller.pk,
                    "category__id__exact": plates.pk,
                }
            ),
            [seller_plate.pk],
        )
        self.assertEqual(
            result_ids(
                {
                    "seller__id__exact": other_seller.pk,
                    "category__id__exact": self.category.pk,
                }
            ),
            [other_mug.pk],
        )
        self.assertEqual(
            result_ids(
                {
                    "seller__id__exact": other_seller.pk,
                    "category__id__exact": plates.pk,
                }
            ),
            [],
        )

    def test_product_changelist_keeps_selected_filter_options(self):
        response = self.client.get(
            reverse("admin:catalog_product_changelist"),
            {
                "seller__id__exact": self.seller.pk,
                "category__id__exact": self.category.pk,
            },
        )

        self.assertEqual(response.status_code, 200)
        seller_options = self.options(response, "seller__id__exact")
        category_options = self.options(response, "category__id__exact")
        self.assertEqual(
            [value for value, selected, _ in seller_options if selected],
            [str(self.seller.pk)],
        )
        self.assertEqual(
            [value for value, selected, _ in category_options if selected],
            [str(self.category.pk)],
        )

    def test_empty_category_filter_redirects_preserving_seller(self):
        other_seller = User.objects.create_user(
            username="other_seller", password="pw", is_seller=True
        )
        Product.objects.create(
            seller=other_seller,
            category=self.category,
            name="Other Mug",
            price=Decimal("10.00"),
            stock=1,
        )
        url = reverse("admin:catalog_product_changelist")

        response = self.client.get(
            url, {"seller__id__exact": self.seller.pk, "category__id__exact": ""}
        )

        self.assertEqual(response.status_code, 302)
        self.assertEqual(
            response["Location"], f"{url}?seller__id__exact={self.seller.pk}"
        )
        self.assertNotIn("e=1", response["Location"])
        followed = self.client.get(response["Location"])
        self.assertEqual(followed.status_code, 200)
        results = [product.pk for product in followed.context["cl"].result_list]
        self.assertEqual(results, [self.product.pk])

    def test_empty_seller_filter_redirects_preserving_category(self):
        plates = Category.objects.create(name="Plates", slug="plates")
        plate = Product.objects.create(
            seller=self.seller,
            category=plates,
            name="White Plate",
            price=Decimal("20.00"),
            stock=2,
        )
        url = reverse("admin:catalog_product_changelist")

        response = self.client.get(
            url, {"seller__id__exact": "", "category__id__exact": plates.pk}
        )

        self.assertEqual(response.status_code, 302)
        self.assertEqual(response["Location"], f"{url}?category__id__exact={plates.pk}")
        self.assertNotIn("e=1", response["Location"])
        followed = self.client.get(response["Location"])
        self.assertEqual(followed.status_code, 200)
        results = [product.pk for product in followed.context["cl"].result_list]
        self.assertEqual(results, [plate.pk])

    def test_both_empty_filters_redirect_to_bare_changelist(self):
        other_seller = User.objects.create_user(
            username="other_seller", password="pw", is_seller=True
        )
        other_product = Product.objects.create(
            seller=other_seller,
            category=self.category,
            name="Other Mug",
            price=Decimal("10.00"),
            stock=1,
        )
        url = reverse("admin:catalog_product_changelist")

        response = self.client.get(
            url, {"seller__id__exact": "", "category__id__exact": ""}
        )

        self.assertEqual(response.status_code, 302)
        self.assertEqual(response["Location"], url)
        self.assertNotIn("e=1", response["Location"])
        followed = self.client.get(response["Location"])
        self.assertEqual(followed.status_code, 200)
        results = [product.pk for product in followed.context["cl"].result_list]
        self.assertEqual(sorted(results), sorted([self.product.pk, other_product.pk]))

    def test_empty_filter_redirect_preserves_unrelated_params(self):
        url = reverse("admin:catalog_product_changelist")

        response = self.client.get(
            url,
            {
                "seller__id__exact": self.seller.pk,
                "category__id__exact": "",
                "p": "1",
            },
        )

        self.assertEqual(response.status_code, 302)
        location = urlsplit(response["Location"])
        self.assertEqual(location.path, url)
        self.assertEqual(
            parse_qs(location.query),
            {"seller__id__exact": [str(self.seller.pk)], "p": ["1"]},
        )
        self.assertNotIn("e=1", response["Location"])
        self.assertNotIn("category__id__exact", response["Location"])
        followed = self.client.get(response["Location"])
        self.assertEqual(followed.status_code, 200)
        results = [product.pk for product in followed.context["cl"].result_list]
        self.assertEqual(results, [self.product.pk])

    def test_non_numeric_filter_value_redirects_with_error_flag(self):
        response = self.client.get(
            reverse("admin:catalog_product_changelist"),
            {"seller__id__exact": "abc"},
        )

        self.assertEqual(response.status_code, 302)
        self.assertEqual(
            response["Location"],
            f"{reverse('admin:catalog_product_changelist')}?e=1",
        )

    def test_view_only_user_sees_product_filters_without_action_buttons(self):
        viewer = self.add_viewer(["view_product"])
        self.client.force_login(viewer)

        response = self.client.get(reverse("admin:catalog_product_changelist"))

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'name="seller__id__exact"')
        self.assertContains(response, 'name="category__id__exact"')
        self.assertContains(response, "All sellers")
        self.assertContains(response, "All categories")
        self.assertEqual(
            [value for value, _, _ in self.options(response, "seller__id__exact")],
            [str(self.seller.pk)],
        )
        self.assertNotContains(response, 'aria-label="Edit product"')
        self.assertNotContains(response, 'aria-label="Delete product"')
        self.assertNotContains(response, 'class="product-action product-action-edit"')
        self.assertNotContains(response, 'class="product-action product-action-delete"')

    def test_category_changelist_has_no_product_filters(self):
        response = self.client.get(reverse("admin:catalog_category_changelist"))

        self.assertEqual(response.status_code, 200)
        self.assertNotContains(response, 'name="seller__id__exact"')
        self.assertNotContains(response, 'name="category__id__exact"')
        self.assertNotContains(response, 'class="product-filters"')

    def assert_product_table_headers(self, response):
        content = response.content.decode()
        self.assertContains(response, '<table id="result_list">')
        thead = content.split("<thead>", 1)[1].split("</thead>", 1)[0]
        for label in ("Name", "Seller", "Category", "Price", "Stock", "Actions"):
            self.assertIn(label, thead)
        return thead.count("<th")

    def test_empty_product_changelist_renders_table_with_empty_state(self):
        Product.objects.all().delete()

        response = self.client.get(reverse("admin:catalog_product_changelist"))

        self.assertEqual(response.status_code, 200)
        column_count = self.assert_product_table_headers(response)
        self.assertContains(
            response,
            f'<td colspan="{column_count}" class="empty-state">No results found.</td>',
            html=False,
        )
        self.assertContains(response, "Total Products: 0")
        self.assertEqual(response.context["cl"].result_count, 0)
        self.assertNotContains(response, 'class="product-action-group"')
        self.assertNotContains(response, 'aria-label="Edit product"')

    def test_product_changelist_empty_after_filter_still_renders_table(self):
        empty_seller = User.objects.create_user(
            username="empty_seller", password="pw", is_seller=True
        )

        response = self.client.get(
            reverse("admin:catalog_product_changelist"),
            {"seller__id__exact": empty_seller.pk},
        )

        self.assertEqual(response.status_code, 200)
        self.assert_product_table_headers(response)
        self.assertContains(response, 'class="empty-state"')
        self.assertContains(response, "No results found.")
        self.assertEqual(response.context["cl"].result_count, 0)
        self.assertNotContains(response, 'class="product-action-group"')


class VendorStaffProductAccessTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.category = Category.objects.get(slug="groceries")
        cls.seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )
        cls.other_seller = User.objects.create_user(
            username="other", password="pw", is_seller=True
        )
        cls.product_staff = User.objects.create_user(
            username="product-staff", password="pw"
        )
        cls.orders_staff = User.objects.create_user(
            username="orders-staff", password="pw"
        )
        cls.empty_staff = User.objects.create_user(
            username="empty-staff", password="pw"
        )
        cls.other_seller_staff = User.objects.create_user(
            username="other-staff", password="pw"
        )
        VendorStaff.objects.create(
            seller=cls.seller,
            user=cls.product_staff,
            permissions=["manage_products"],
        )
        VendorStaff.objects.create(
            seller=cls.seller,
            user=cls.orders_staff,
            permissions=["manage_orders"],
        )
        VendorStaff.objects.create(
            seller=cls.seller, user=cls.empty_staff, permissions=[]
        )
        VendorStaff.objects.create(
            seller=cls.other_seller,
            user=cls.other_seller_staff,
            permissions=["manage_products"],
        )

    def make_product(self, seller=None, **kwargs):
        fields = {
            "seller": seller or self.seller,
            "category": self.category,
            "name": "Product",
            "price": Decimal("10.00"),
            "stock": 5,
        }
        fields.update(kwargs)
        return Product.objects.create(**fields)

    def product_data(self, **overrides):
        data = {
            "name": "Rice",
            "description": "Long grain",
            "price": "12.50",
            "stock": 7,
            "category": self.category.id,
        }
        data.update(overrides)
        return data

    def test_staff_with_manage_products_lists_vendor_products_in_mine(self):
        mine = self.make_product(name="Mine")
        self.make_product(name="Also mine", price=Decimal("20.00"))
        self.make_product(seller=self.other_seller, name="Theirs")
        self.client.force_authenticate(self.product_staff)

        response = self.client.get(MINE_URL)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 2)
        self.assertIn(mine.id, {row["id"] for row in response.data["results"]})
        self.assertEqual(
            {row["seller_username"] for row in response.data["results"]}, {"seller"}
        )

    def test_staff_create_sets_vendor_as_owner(self):
        self.client.force_authenticate(self.product_staff)

        response = self.client.post(
            PRODUCT_LIST_URL,
            self.product_data(seller=self.other_seller.id),
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        product = Product.objects.get()
        self.assertEqual(product.seller, self.seller)
        self.assertEqual(response.data["seller"], self.seller.id)
        self.assertEqual(response.data["seller_username"], "seller")

    def test_staff_updates_and_deletes_vendor_product(self):
        product = self.make_product()
        self.client.force_authenticate(self.product_staff)

        patch = self.client.patch(
            f"{PRODUCT_LIST_URL}{product.id}/", {"price": "9.99"}, format="json"
        )
        delete = self.client.delete(f"{PRODUCT_LIST_URL}{product.id}/")

        self.assertEqual(patch.status_code, 200)
        self.assertEqual(patch.data["price"], "9.99")
        self.assertEqual(delete.status_code, 204)
        self.assertFalse(Product.objects.filter(pk=product.id).exists())

    def test_staff_updates_vendor_stock(self):
        product = self.make_product(stock=10)
        self.client.force_authenticate(self.product_staff)

        response = self.client.post(
            f"{PRODUCT_LIST_URL}{product.id}/stock/", {"stock": 4}, format="json"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["stock"], 4)
        self.assertTrue(response.data["is_low_stock"])
        product.refresh_from_db()
        self.assertEqual(product.stock, 4)

    def test_staff_cannot_touch_other_vendors_product(self):
        product = self.make_product(seller=self.other_seller, stock=5)
        self.client.force_authenticate(self.product_staff)

        patch = self.client.patch(
            f"{PRODUCT_LIST_URL}{product.id}/", {"price": "1.00"}, format="json"
        )
        delete = self.client.delete(f"{PRODUCT_LIST_URL}{product.id}/")
        stock = self.client.post(
            f"{PRODUCT_LIST_URL}{product.id}/stock/", {"stock": 1}, format="json"
        )

        self.assertEqual(patch.status_code, 403)
        self.assertEqual(delete.status_code, 403)
        self.assertEqual(stock.status_code, 404)
        product.refresh_from_db()
        self.assertEqual(product.price, Decimal("10.00"))
        self.assertEqual(product.stock, 5)

    def test_orders_only_and_no_permission_staff_cannot_write(self):
        product = self.make_product()
        for user in (self.orders_staff, self.empty_staff):
            with self.subTest(user=user.username):
                self.client.force_authenticate(user)
                create = self.client.post(
                    PRODUCT_LIST_URL, self.product_data(), format="json"
                )
                patch = self.client.patch(
                    f"{PRODUCT_LIST_URL}{product.id}/",
                    {"price": "1.00"},
                    format="json",
                )
                delete = self.client.delete(f"{PRODUCT_LIST_URL}{product.id}/")
                stock = self.client.post(
                    f"{PRODUCT_LIST_URL}{product.id}/stock/",
                    {"stock": 1},
                    format="json",
                )
                self.assertEqual(create.status_code, 403)
                self.assertEqual(patch.status_code, 403)
                self.assertEqual(delete.status_code, 403)
                self.assertEqual(stock.status_code, 403)
                self.assertEqual(Product.objects.count(), 1)
                product.refresh_from_db()
                self.assertEqual(product.price, Decimal("10.00"))
                self.assertEqual(product.stock, 5)

    def test_other_vendors_staff_lists_and_manages_only_their_vendors_products(self):
        own = self.make_product(name="Own")
        theirs = self.make_product(seller=self.other_seller, name="Theirs")
        self.client.force_authenticate(self.other_seller_staff)

        mine = self.client.get(MINE_URL)
        self.assertEqual(mine.status_code, 200)
        self.assertEqual(mine.data["count"], 1)
        self.assertEqual(mine.data["results"][0]["id"], theirs.id)
        self.assertEqual(mine.data["results"][0]["seller_username"], "other")

        patch = self.client.patch(
            f"{PRODUCT_LIST_URL}{own.id}/", {"price": "1.00"}, format="json"
        )
        delete = self.client.delete(f"{PRODUCT_LIST_URL}{own.id}/")
        stock = self.client.post(
            f"{PRODUCT_LIST_URL}{own.id}/stock/", {"stock": 1}, format="json"
        )
        self.assertEqual(patch.status_code, 403)
        self.assertEqual(delete.status_code, 403)
        self.assertEqual(stock.status_code, 404)
        own.refresh_from_db()
        self.assertEqual(own.price, Decimal("10.00"))
        self.assertEqual(own.stock, 5)

        created = self.client.post(
            PRODUCT_LIST_URL, self.product_data(name="Chips"), format="json"
        )
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.data["seller"], self.other_seller.id)
        self.assertEqual(created.data["seller_username"], "other")

        edit_theirs = self.client.patch(
            f"{PRODUCT_LIST_URL}{theirs.id}/", {"price": "3.00"}, format="json"
        )
        self.assertEqual(edit_theirs.status_code, 200)
        self.assertEqual(edit_theirs.data["price"], "3.00")

    def test_public_get_is_unchanged(self):
        product = self.make_product()

        detail = self.client.get(f"{PRODUCT_LIST_URL}{product.id}/")
        listing = self.client.get(PRODUCT_LIST_URL)

        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.data["id"], product.id)
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(listing.data["count"], 1)
