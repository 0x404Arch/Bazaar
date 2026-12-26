from decimal import Decimal
from types import SimpleNamespace
from unittest import mock

from django.conf import settings
from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework.permissions import IsAdminUser
from rest_framework.test import APIClient, APITestCase

from catalog.models import Category, Product
from orders.models import Order, OrderItem

from .models import VendorStaff
from .permissions import (
    CanManageOrders,
    CanManageProducts,
    IsSeller,
    IsSellerOrReadOnly,
    SameOrigin,
    acting_seller,
    vendor_staff_permissions,
)

User = get_user_model()

REGISTER_URL = "/api/auth/register/"
LOGIN_URL = "/api/auth/login/"
REFRESH_URL = "/api/auth/refresh/"
LOGOUT_URL = "/api/auth/logout/"
ME_URL = "/api/auth/me/"
CATEGORIES_URL = "/api/categories/"

USER_FIELDS = {
    "id",
    "username",
    "email",
    "is_seller",
    "is_staff",
    "staff_permissions",
}

THROTTLE_CACHES = {
    "default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}
}


def throttle_limit(scope):
    rate = settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"][scope]
    return int(rate.split("/")[0])


class UserModelTests(TestCase):
    def test_user_model_is_accounts_user(self):
        self.assertEqual(get_user_model()._meta.label, "accounts.User")

    def test_create_user_makes_a_regular_non_staff_user(self):
        user = User.objects.create_user(username="buyer", password="secret123")
        self.assertEqual(user.username, "buyer")
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)
        self.assertFalse(user.is_seller)
        self.assertTrue(user.check_password("secret123"))


class AdminTests(TestCase):
    def test_is_seller_is_editable_in_admin(self):
        model_admin = admin.site._registry[User]
        self.assertIn("is_seller", model_admin.list_display)
        self.assertEqual(model_admin.list_filter, ())
        self.assertTrue(model_admin.search_fields)
        fieldset_fields = [
            field for _, options in model_admin.fieldsets for field in options["fields"]
        ]
        self.assertIn("is_seller", fieldset_fields)

    def test_user_changelist_search_and_actions(self):
        admin_user = User.objects.create_superuser(
            username="admin", email="admin@example.com", password="pw"
        )
        user = User.objects.create_user(
            username="stark", email="stark@example.com", password="pw"
        )
        User.objects.create_user(
            username="buyer", email="buyer@example.com", password="pw"
        )
        self.client.force_login(admin_user)
        url = reverse("admin:accounts_user_changelist")

        response = self.client.get(url)

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'name="q"')
        self.assertContains(response, "Total Users: 3")
        self.assertContains(response, 'aria-label="Edit user"')
        self.assertContains(response, 'aria-label="Delete user"')
        self.assertNotContains(response, 'id="changelist-filter"')
        self.assertNotContains(response, 'name="action"')
        self.assertIsNone(admin.site._registry[User].list_display_links)

        search = self.client.get(url, {"q": "stark"})
        self.assertEqual(list(search.context["cl"].result_list), [user])

    def test_sidebar_users_link_shows_sellers_and_customers(self):
        admin_user = User.objects.create_superuser(
            username="admin", email="admin@example.com", password="pw"
        )
        User.objects.create_user(
            username="seller", email="seller@example.com", password="pw", is_seller=True
        )
        customer = User.objects.create_user(
            username="tony", email="tony@gmail.com", password="pw"
        )
        self.client.force_login(admin_user)
        url = reverse("admin:accounts_user_changelist")

        response = self.client.get(reverse("admin:index"))

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, f'href="{url}"')
        self.assertNotContains(response, "is_seller__exact")

        changelist = self.client.get(url)
        self.assertEqual(changelist.status_code, 200)
        self.assertIn(customer, changelist.context["cl"].result_list)

    def test_user_changelist_search_with_no_matches_renders_empty_table(self):
        admin_user = User.objects.create_superuser(
            username="admin", email="admin@example.com", password="pw"
        )
        self.client.force_login(admin_user)

        response = self.client.get(
            reverse("admin:accounts_user_changelist"), {"q": "no-such-user"}
        )

        self.assertEqual(response.status_code, 200)
        content = response.content.decode()
        self.assertContains(response, '<table id="result_list">')
        thead = content.split("<thead>", 1)[1].split("</thead>", 1)[0]
        for label in (
            "Username",
            "Email address",
            "Is seller",
            "Staff status",
            "Active",
        ):
            self.assertIn(label, thead)
        self.assertContains(response, 'class="empty-state"')
        self.assertContains(response, "No results found.")
        self.assertContains(response, "Total Users: 0")
        self.assertEqual(response.context["cl"].result_count, 0)
        self.assertNotContains(response, 'class="user-action-group"')

    def test_admin_can_flip_is_seller_through_change_form(self):
        admin_user = User.objects.create_superuser(
            username="admin", email="admin@example.com", password="S3curePass!"
        )
        user = User.objects.create_user(
            username="seller", email="s@example.com", password="S3curePass!"
        )
        self.client.force_login(admin_user)
        response = self.client.post(
            reverse("admin:accounts_user_change", args=[user.pk]),
            {
                "username": "seller",
                "email": "s@example.com",
                "is_active": "on",
                "is_seller": "on",
                "date_joined_0": user.date_joined.strftime("%Y-%m-%d"),
                "date_joined_1": user.date_joined.strftime("%H:%M:%S"),
            },
        )
        self.assertEqual(response.status_code, 302)
        user.refresh_from_db()
        self.assertTrue(user.is_seller)

    def test_admin_branding_suits_bazaar(self):
        admin_user = User.objects.create_superuser(
            username="admin", email="admin@example.com", password="S3curePass!"
        )
        self.client.force_login(admin_user)

        response = self.client.get(reverse("admin:index"))

        self.assertEqual(response.status_code, 200)
        self.assertRegex(
            response.content.decode(),
            r'class="selected-nav-title">\s*Overview\s*</span>',
        )
        self.assertNotContains(response, 'class="selected-nav-icon"')
        self.assertContains(response, "theme-toggle")
        self.assertNotRegex(
            response.content.decode(),
            r"<h1[^>]*>\s*Marketplace overview\s*</h1>",
        )
        self.assertNotRegex(
            response.content.decode(),
            r"<h1[^>]*>\s*Overview\s*</h1>",
        )
        self.assertContains(response, 'id="sidebar-toggle"')
        self.assertContains(response, 'aria-expanded="true"')
        self.assertNotContains(response, "sidebar-logout")
        self.assertContains(response, "Log out")
        self.assertContains(response, "bazaar-admin-sidebar")
        self.assertContains(response, "<strong>Admin</strong>")
        self.assertContains(response, "--primary: #c2410c")
        self.assertContains(response, "--header-link-color: #292524")
        self.assertContains(response, 'if (!localStorage.getItem("theme"))')

    def test_admin_header_shows_selected_sidebar_option(self):
        admin_user = User.objects.create_superuser(
            username="admin", email="admin@example.com", password="S3curePass!"
        )
        self.client.force_login(admin_user)

        response = self.client.get(reverse("admin:catalog_product_changelist"))

        self.assertEqual(response.status_code, 200)
        self.assertRegex(
            response.content.decode(),
            r'class="selected-nav-title">\s*Products\s*</span>',
        )

    def test_superuser_dashboard_uses_marketplace_data(self):
        admin_user = User.objects.create_superuser(
            username="admin", email="admin@example.com", password="S3curePass!"
        )
        seller = User.objects.create_user(
            username="seller", password="S3curePass!", is_seller=True
        )
        buyer = User.objects.create_user(username="buyer", password="S3curePass!")
        category = Category.objects.create(name="Produce", slug="produce")
        product = Product.objects.create(
            seller=seller,
            category=category,
            name="Apples",
            price=Decimal("12.50"),
            stock=3,
        )
        order = Order.objects.create(
            buyer=buyer,
            status=Order.Status.DELIVERED,
            subtotal=Decimal("25.00"),
            delivery_fee=Decimal("5.00"),
            total=Decimal("30.00"),
            shipping_name="Buyer",
            shipping_phone="1234567890",
            shipping_address="Market Road",
        )
        OrderItem.objects.create(
            order=order,
            product=product,
            seller=seller,
            product_name=product.name,
            price=Decimal("12.50"),
            quantity=2,
            status=Order.Status.DELIVERED,
        )
        self.client.force_login(admin_user)

        response = self.client.get(reverse("admin:index"), {"period": "all"})

        self.assertEqual(response.status_code, 200)
        dashboard = response.context["dashboard"]
        self.assertEqual(dashboard["period"], "all")
        self.assertEqual(dashboard["order_count"], 1)
        self.assertEqual(dashboard["revenue"], Decimal("30.00"))
        self.assertEqual(dashboard["delivered_count"], 1)
        self.assertEqual(dashboard["customer_count"], 2)
        self.assertEqual(dashboard["seller_count"], 1)
        self.assertEqual(dashboard["low_stock_count"], 1)
        self.assertEqual(dashboard["top_sellers"][0]["revenue"], Decimal("25.00"))
        self.assertContains(response, "Orders per day")
        self.assertContains(response, "Top Vendors")
        self.assertContains(response, "Order status")
        self.assertContains(response, "Recent orders")

    def test_non_superuser_staff_does_not_receive_dashboard_metrics(self):
        staff_user = User.objects.create_user(
            username="staff", password="S3curePass!", is_staff=True
        )
        self.client.force_login(staff_user)

        response = self.client.get(reverse("admin:index"))

        self.assertEqual(response.status_code, 200)
        self.assertNotIn("dashboard", response.context)
        self.assertNotContains(response, "Platform health at a glance")

    def test_admin_login_page_keeps_brand_and_theme_toggle(self):
        response = self.client.get(reverse("admin:login"))

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Bazaar Admin")
        self.assertContains(response, "theme-toggle")

    def assert_header_refresh_button(self, response):
        self.assertEqual(response.status_code, 200)
        html = response.content.decode()
        self.assertContains(response, 'class="refresh-button"')
        self.assertContains(response, "<svg")
        self.assertContains(response, ">Refresh</span>")
        self.assertContains(response, 'onclick="window.location.reload()"')
        button = html.index('class="refresh-button"')
        self.assertLess(html.index('<header id="header"'), button)
        self.assertLess(button, html.index('id="user-tools"'))

    def test_refresh_button_in_header_on_admin_pages(self):
        admin_user = User.objects.create_superuser(
            username="admin", email="admin@example.com", password="S3curePass!"
        )
        seller = User.objects.create_user(
            username="seller", password="S3curePass!", is_seller=True
        )
        category = Category.objects.create(name="Produce", slug="produce")
        product = Product.objects.create(
            seller=seller,
            category=category,
            name="Apples",
            price=Decimal("12.50"),
            stock=3,
        )
        self.client.force_login(admin_user)

        for name, args in (
            ("admin:index", ()),
            ("admin:catalog_product_changelist", ()),
            ("admin:catalog_product_change", (product.pk,)),
            ("admin:accounts_user_changelist", ()),
        ):
            with self.subTest(url_name=name):
                self.assert_header_refresh_button(
                    self.client.get(reverse(name, args=args))
                )

    def test_refresh_button_shown_on_password_change_page(self):
        admin_user = User.objects.create_superuser(
            username="admin", email="admin@example.com", password="S3curePass!"
        )
        self.client.force_login(admin_user)

        response = self.client.get(reverse("admin:password_change"))

        self.assert_header_refresh_button(response)

    def test_dashboard_has_exactly_one_refresh_button_and_mobile_rule(self):
        admin_user = User.objects.create_superuser(
            username="admin", email="admin@example.com", password="S3curePass!"
        )
        self.client.force_login(admin_user)

        response = self.client.get(reverse("admin:index"))
        html = response.content.decode()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(html.count('onclick="window.location.reload()"'), 1)
        self.assertEqual(html.count('class="refresh-button"'), 1)
        self.assertIn(".refresh-button span { display: none; }", html)

    def test_admin_login_page_has_no_refresh_button(self):
        response = self.client.get(reverse("admin:login"))

        self.assertEqual(response.status_code, 200)
        self.assertNotContains(response, 'class="refresh-button"')
        self.assertNotContains(response, "window.location.reload()")


class RegisterTests(APITestCase):
    def test_register_creates_user_and_sets_cookies(self):
        response = self.client.post(
            REGISTER_URL,
            {
                "username": "newbuyer",
                "email": "b@example.com",
                "password": "S3curePass!",
            },
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(set(response.data), USER_FIELDS)
        self.assertEqual(response.data["username"], "newbuyer")
        self.assertEqual(response.data["email"], "b@example.com")
        self.assertFalse(response.data["is_seller"])
        self.assertFalse(response.data["is_staff"])

        user = User.objects.get(username="newbuyer")
        self.assertFalse(user.is_seller)
        self.assertTrue(user.check_password("S3curePass!"))

        for name in ("access_token", "refresh_token"):
            cookie = response.cookies[name]
            self.assertTrue(cookie["httponly"])
            self.assertEqual(cookie["samesite"], "Lax")
            self.assertEqual(cookie["path"], "/")

    def test_register_never_returns_tokens_in_body(self):
        response = self.client.post(
            REGISTER_URL,
            {
                "username": "newbuyer",
                "email": "b@example.com",
                "password": "S3curePass!",
            },
        )
        body = str(response.data)
        self.assertNotIn("access", body)
        self.assertNotIn("refresh", body)
        self.assertNotIn("token", body)

    def test_register_duplicate_username_is_400(self):
        User.objects.create_user(username="taken", password="S3curePass!")
        response = self.client.post(
            REGISTER_URL,
            {"username": "taken", "email": "b@example.com", "password": "S3curePass!"},
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("username", response.data)

    def test_register_weak_password_is_400(self):
        response = self.client.post(
            REGISTER_URL,
            {"username": "newbuyer", "email": "b@example.com", "password": "123"},
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("password", response.data)
        self.assertFalse(User.objects.filter(username="newbuyer").exists())

    def test_register_password_similar_to_username_is_400(self):
        response = self.client.post(
            REGISTER_URL,
            {
                "username": "newbuyer",
                "email": "b@example.com",
                "password": "newbuyer123",
            },
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("password", response.data)
        self.assertIsInstance(response.data["password"], list)
        self.assertFalse(User.objects.filter(username="newbuyer").exists())

    def test_register_works_with_garbage_access_cookie(self):
        self.client.cookies["access_token"] = "garbage"
        response = self.client.post(
            REGISTER_URL,
            {
                "username": "newbuyer",
                "email": "b@example.com",
                "password": "S3curePass!",
            },
        )
        self.assertEqual(response.status_code, 201)
        self.assertTrue(User.objects.filter(username="newbuyer").exists())

    def test_register_rejects_cross_site_origin(self):
        response = self.client.post(
            REGISTER_URL,
            {
                "username": "newbuyer",
                "email": "b@example.com",
                "password": "S3curePass!",
            },
            HTTP_ORIGIN="http://evil.example",
        )
        self.assertEqual(response.status_code, 403)
        self.assertFalse(User.objects.filter(username="newbuyer").exists())

    def test_register_allows_same_origin(self):
        response = self.client.post(
            REGISTER_URL,
            {
                "username": "newbuyer",
                "email": "b@example.com",
                "password": "S3curePass!",
            },
            HTTP_ORIGIN="http://localhost",
        )
        self.assertEqual(response.status_code, 201)

    def test_register_ignores_role_fields_in_payload(self):
        response = self.client.post(
            REGISTER_URL,
            {
                "username": "newbuyer",
                "email": "b@example.com",
                "password": "S3curePass!",
                "is_seller": True,
                "is_staff": True,
            },
        )
        self.assertEqual(response.status_code, 201)
        self.assertFalse(response.data["is_seller"])
        self.assertFalse(response.data["is_staff"])
        user = User.objects.get(username="newbuyer")
        self.assertFalse(user.is_seller)
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)

    @override_settings(COOKIE_SECURE=False)
    def test_register_cookies_are_not_secure_by_default(self):
        response = self.client.post(
            REGISTER_URL,
            {
                "username": "newbuyer",
                "email": "b@example.com",
                "password": "S3curePass!",
            },
        )
        for name in ("access_token", "refresh_token"):
            self.assertFalse(response.cookies[name]["secure"])

    @override_settings(COOKIE_SECURE=True)
    def test_register_cookies_are_secure_when_enabled(self):
        response = self.client.post(
            REGISTER_URL,
            {
                "username": "newbuyer",
                "email": "b@example.com",
                "password": "S3curePass!",
            },
        )
        for name in ("access_token", "refresh_token"):
            self.assertTrue(response.cookies[name]["secure"])

    def test_register_non_string_username_is_400(self):
        for username in ([], {}, True):
            with self.subTest(username=username):
                response = self.client.post(
                    REGISTER_URL,
                    {
                        "username": username,
                        "email": "b@example.com",
                        "password": "S3curePass!",
                    },
                    format="json",
                )
                self.assertEqual(response.status_code, 400)
                self.assertIn("username", response.data)


class LoginTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="buyer", email="b@example.com", password="S3curePass!"
        )

    def test_login_returns_user_and_sets_cookies(self):
        response = self.client.post(
            LOGIN_URL, {"username": "buyer", "password": "S3curePass!"}
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(set(response.data), USER_FIELDS)
        self.assertFalse(response.data["is_seller"])
        self.assertIn("access_token", response.cookies)
        self.assertIn("refresh_token", response.cookies)

    def test_wrong_password_is_401_without_cookies(self):
        response = self.client.post(
            LOGIN_URL, {"username": "buyer", "password": "nope"}
        )
        self.assertEqual(response.status_code, 401)
        self.assertIn("detail", response.data)
        self.assertNotIn("access_token", response.cookies)
        self.assertNotIn("refresh_token", response.cookies)

    def test_inactive_user_is_401(self):
        self.user.is_active = False
        self.user.save()
        response = self.client.post(
            LOGIN_URL, {"username": "buyer", "password": "S3curePass!"}
        )
        self.assertEqual(response.status_code, 401)
        self.assertNotIn("access_token", response.cookies)

    def test_non_dict_body_is_401(self):
        response = self.client.post(LOGIN_URL, [1, 2], format="json")
        self.assertEqual(response.status_code, 401)
        self.assertNotIn("access_token", response.cookies)

    def test_non_string_username_or_password_is_401(self):
        for body in (
            {"username": 123, "password": "S3curePass!"},
            {"username": "buyer", "password": 123},
            {"username": "buyer", "password": True},
            {"username": "buyer", "password": {"a": 1}},
            {"username": "buyer", "password": ["x"]},
            {"username": "buyer", "password": None},
        ):
            with self.subTest(body=body):
                response = self.client.post(LOGIN_URL, body, format="json")
                self.assertEqual(response.status_code, 401)
                self.assertNotIn("access_token", response.cookies)

    def test_failed_login_returns_bearer_challenge(self):
        response = self.client.post(
            LOGIN_URL, {"username": "buyer", "password": "nope"}
        )
        self.assertEqual(response.status_code, 401)
        self.assertIn("Bearer", response["WWW-Authenticate"])

    def test_login_works_with_garbage_access_cookie(self):
        self.client.cookies["access_token"] = "garbage"
        response = self.client.post(
            LOGIN_URL, {"username": "buyer", "password": "S3curePass!"}
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn("access_token", response.cookies)
        self.assertIn("refresh_token", response.cookies)

    def test_login_rejects_cross_site_origin(self):
        response = self.client.post(
            LOGIN_URL,
            {"username": "buyer", "password": "S3curePass!"},
            HTTP_ORIGIN="http://evil.example",
        )
        self.assertEqual(response.status_code, 403)
        self.assertNotIn("access_token", response.cookies)

    def test_login_allows_same_origin(self):
        response = self.client.post(
            LOGIN_URL,
            {"username": "buyer", "password": "S3curePass!"},
            HTTP_ORIGIN="http://localhost",
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn("access_token", response.cookies)

    @override_settings(COOKIE_SECURE=False)
    def test_login_cookies_are_not_secure_by_default(self):
        response = self.client.post(
            LOGIN_URL, {"username": "buyer", "password": "S3curePass!"}
        )
        for name in ("access_token", "refresh_token"):
            self.assertFalse(response.cookies[name]["secure"])

    @override_settings(COOKIE_SECURE=True)
    def test_login_cookies_are_secure_when_enabled(self):
        response = self.client.post(
            LOGIN_URL, {"username": "buyer", "password": "S3curePass!"}
        )
        for name in ("access_token", "refresh_token"):
            self.assertTrue(response.cookies[name]["secure"])


class MeTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="buyer", email="b@example.com", password="S3curePass!"
        )

    def test_anonymous_is_401(self):
        response = self.client.get(ME_URL)
        self.assertEqual(response.status_code, 401)

    def test_logged_in_buyer_gets_own_profile(self):
        self.client.post(LOGIN_URL, {"username": "buyer", "password": "S3curePass!"})
        response = self.client.get(ME_URL)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(set(response.data), USER_FIELDS)
        self.assertEqual(response.data["username"], "buyer")
        self.assertFalse(response.data["is_seller"])
        self.assertFalse(response.data["is_staff"])
        self.assertEqual(response.data["staff_permissions"], [])

    def test_admin_flipping_is_seller_applies_to_existing_cookie(self):
        self.client.post(LOGIN_URL, {"username": "buyer", "password": "S3curePass!"})
        User.objects.filter(pk=self.user.pk).update(is_seller=True)

        response = self.client.get(ME_URL)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["is_seller"])

    def test_is_staff_is_visible(self):
        self.user.is_staff = True
        self.user.save()
        self.client.post(LOGIN_URL, {"username": "buyer", "password": "S3curePass!"})
        response = self.client.get(ME_URL)
        self.assertTrue(response.data["is_staff"])

    def test_seller_and_admin_profiles_report_their_flags(self):
        for username, flags in (
            ("seller", {"is_seller": True}),
            ("admin", {"is_staff": True}),
        ):
            with self.subTest(username=username):
                User.objects.create_user(
                    username=username, password="S3curePass!", **flags
                )
                self.client.post(
                    LOGIN_URL, {"username": username, "password": "S3curePass!"}
                )
                response = self.client.get(ME_URL)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(
                    response.data["is_seller"], flags.get("is_seller", False)
                )
                self.assertEqual(
                    response.data["is_staff"], flags.get("is_staff", False)
                )
                self.assertEqual(response.data["staff_permissions"], [])


class RefreshTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="buyer", email="b@example.com", password="S3curePass!"
        )

    def test_refresh_sets_new_access_cookie(self):
        self.client.post(LOGIN_URL, {"username": "buyer", "password": "S3curePass!"})
        response = self.client.post(REFRESH_URL)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, {"detail": "ok"})
        self.assertIn("access_token", response.cookies)
        self.assertTrue(response.cookies["access_token"]["httponly"])

    def test_refresh_without_cookie_is_401(self):
        response = APIClient().post(REFRESH_URL)
        self.assertEqual(response.status_code, 401)

    def test_refresh_with_garbage_cookie_is_401(self):
        self.client.cookies["refresh_token"] = "garbage"
        response = self.client.post(REFRESH_URL)
        self.assertEqual(response.status_code, 401)

    def test_refresh_works_with_garbage_access_cookie(self):
        self.client.post(LOGIN_URL, {"username": "buyer", "password": "S3curePass!"})
        self.client.cookies["access_token"] = "garbage"
        response = self.client.post(REFRESH_URL)
        self.assertEqual(response.status_code, 200)
        self.assertIn("access_token", response.cookies)
        self.assertNotEqual(response.cookies["access_token"].value, "garbage")

    def test_refresh_for_inactive_user_is_401(self):
        self.client.post(LOGIN_URL, {"username": "buyer", "password": "S3curePass!"})
        self.user.is_active = False
        self.user.save()
        response = self.client.post(REFRESH_URL)
        self.assertEqual(response.status_code, 401)
        self.assertNotIn("access_token", response.cookies)

    def test_refresh_for_deleted_user_is_401(self):
        self.client.post(LOGIN_URL, {"username": "buyer", "password": "S3curePass!"})
        self.user.delete()
        response = self.client.post(REFRESH_URL)
        self.assertEqual(response.status_code, 401)
        self.assertNotIn("access_token", response.cookies)

    def test_refresh_rejects_cross_site_origin(self):
        self.client.post(LOGIN_URL, {"username": "buyer", "password": "S3curePass!"})
        response = self.client.post(REFRESH_URL, HTTP_ORIGIN="http://evil.example")
        self.assertEqual(response.status_code, 403)
        self.assertNotIn("access_token", response.cookies)

    def test_refresh_allows_same_origin(self):
        self.client.post(LOGIN_URL, {"username": "buyer", "password": "S3curePass!"})
        response = self.client.post(REFRESH_URL, HTTP_ORIGIN="http://localhost")
        self.assertEqual(response.status_code, 200)
        self.assertIn("access_token", response.cookies)


class LogoutTests(APITestCase):
    def test_logout_clears_cookies_and_deauthenticates(self):
        User.objects.create_user(username="buyer", password="S3curePass!")
        self.client.post(LOGIN_URL, {"username": "buyer", "password": "S3curePass!"})

        response = self.client.post(LOGOUT_URL)
        self.assertEqual(response.status_code, 204)
        for name in ("access_token", "refresh_token"):
            self.assertEqual(response.cookies[name].value, "")
        self.assertEqual(self.client.get(ME_URL).status_code, 401)

    def test_logout_works_with_garbage_access_cookie(self):
        self.client.cookies["access_token"] = "garbage"
        response = self.client.post(LOGOUT_URL)
        self.assertEqual(response.status_code, 204)
        for name in ("access_token", "refresh_token"):
            self.assertEqual(response.cookies[name].value, "")

    def test_logout_rejects_cross_site_origin(self):
        response = self.client.post(LOGOUT_URL, HTTP_ORIGIN="http://evil.example")
        self.assertEqual(response.status_code, 403)

    def test_logout_allows_same_origin(self):
        response = self.client.post(LOGOUT_URL, HTTP_ORIGIN="http://localhost")
        self.assertEqual(response.status_code, 204)


class SameOriginTests(TestCase):
    def request(self, origin=None, method="POST"):
        meta = {} if origin is None else {"HTTP_ORIGIN": origin}
        return SimpleNamespace(META=meta, method=method)

    def test_allows_missing_origin(self):
        self.assertTrue(SameOrigin().has_permission(self.request(), None))

    def test_allows_allowed_host(self):
        for origin in ("http://localhost", "http://localhost:3000"):
            with self.subTest(origin=origin):
                self.assertTrue(SameOrigin().has_permission(self.request(origin), None))

    def test_rejects_other_origin_null_and_malformed(self):
        for origin in ("http://evil.example", "null", "not a url", "http://[::1"):
            with self.subTest(origin=origin):
                self.assertFalse(
                    SameOrigin().has_permission(self.request(origin), None)
                )

    def test_allows_safe_methods_with_foreign_origin(self):
        for method in ("GET", "HEAD", "OPTIONS"):
            with self.subTest(method=method):
                self.assertTrue(
                    SameOrigin().has_permission(
                        self.request("http://evil.example", method=method), None
                    )
                )


class PermissionTests(TestCase):
    def setUp(self):
        self.buyer = User.objects.create_user(username="buyer", password="x")
        self.seller = User.objects.create_user(
            username="seller", password="x", is_seller=True
        )
        self.other_seller = User.objects.create_user(
            username="other-seller", password="x", is_seller=True
        )
        self.admin = User.objects.create_user(
            username="admin", password="x", is_staff=True
        )
        self.anonymous = SimpleNamespace(is_authenticated=False, id=None)

    def request(self, user, method="POST"):
        return SimpleNamespace(user=user, method=method)

    def test_is_seller(self):
        permission = IsSeller()
        self.assertFalse(permission.has_permission(self.request(self.anonymous), None))
        self.assertFalse(permission.has_permission(self.request(self.buyer), None))
        self.assertFalse(permission.has_permission(self.request(self.admin), None))
        self.assertTrue(permission.has_permission(self.request(self.seller), None))

    def test_is_admin_user(self):
        permission = IsAdminUser()
        self.assertFalse(permission.has_permission(self.request(self.buyer), None))
        self.assertFalse(permission.has_permission(self.request(self.seller), None))
        self.assertTrue(permission.has_permission(self.request(self.admin), None))

    def test_seller_or_read_only_allows_anonymous_safe_methods(self):
        permission = IsSellerOrReadOnly()
        self.assertTrue(
            permission.has_permission(self.request(self.anonymous, "GET"), None)
        )

    def test_seller_or_read_only_denies_anonymous_unsafe(self):
        permission = IsSellerOrReadOnly()
        self.assertFalse(
            permission.has_permission(self.request(self.anonymous, "POST"), None)
        )

    def test_seller_or_read_only_allows_buyer_safe_methods(self):
        permission = IsSellerOrReadOnly()
        for method in ("GET", "HEAD", "OPTIONS"):
            with self.subTest(method=method):
                self.assertTrue(
                    permission.has_permission(self.request(self.buyer, method), None)
                )

    def test_seller_or_read_only_denies_buyer_unsafe(self):
        permission = IsSellerOrReadOnly()
        for method in ("POST", "PUT", "PATCH", "DELETE"):
            with self.subTest(method=method):
                self.assertFalse(
                    permission.has_permission(self.request(self.buyer, method), None)
                )

    def test_seller_or_read_only_allows_seller_unsafe(self):
        permission = IsSellerOrReadOnly()
        self.assertTrue(
            permission.has_permission(self.request(self.seller, "POST"), None)
        )

    def test_seller_or_read_only_denies_admin_unsafe(self):
        permission = IsSellerOrReadOnly()
        for method in ("POST", "PUT", "PATCH", "DELETE"):
            with self.subTest(method=method):
                self.assertFalse(
                    permission.has_permission(self.request(self.admin, method), None)
                )

    def test_seller_or_read_only_allows_admin_safe_methods(self):
        permission = IsSellerOrReadOnly()
        self.assertTrue(
            permission.has_permission(self.request(self.admin, "GET"), None)
        )

    def test_object_permission_allows_owner_and_denies_other_seller(self):
        permission = IsSellerOrReadOnly()
        own = SimpleNamespace(seller_id=self.seller.id)
        other = SimpleNamespace(seller_id=self.other_seller.id)
        self.assertNotEqual(self.seller.id, self.other_seller.id)

        self.assertTrue(
            permission.has_object_permission(
                self.request(self.seller, "PATCH"), None, own
            )
        )
        self.assertFalse(
            permission.has_object_permission(
                self.request(self.seller, "PATCH"), None, other
            )
        )
        self.assertTrue(
            permission.has_object_permission(
                self.request(self.other_seller, "PATCH"), None, other
            )
        )
        self.assertFalse(
            permission.has_object_permission(
                self.request(self.other_seller, "PATCH"), None, own
            )
        )
        self.assertTrue(
            permission.has_object_permission(
                self.request(self.buyer, "GET"), None, other
            )
        )

    def test_object_permission_allows_anonymous_safe_methods(self):
        permission = IsSellerOrReadOnly()
        product = SimpleNamespace(seller_id=self.seller.id)
        self.assertTrue(
            permission.has_object_permission(
                self.request(self.anonymous, "GET"), None, product
            )
        )
        self.assertFalse(
            permission.has_object_permission(
                self.request(self.anonymous, "PATCH"), None, product
            )
        )


class ThrottleCacheConfigTests(TestCase):
    def test_test_mode_uses_dummy_cache(self):
        self.assertEqual(
            settings.CACHES["default"]["BACKEND"],
            "django.core.cache.backends.dummy.DummyCache",
        )

    def test_dummy_cache_never_accumulates_throttle_counters(self):
        User.objects.create_user(username="buyer", password="S3curePass!")

        for _ in range(throttle_limit("login") + 1):
            response = self.client.post(
                LOGIN_URL, {"username": "buyer", "password": "wrong"}
            )
            self.assertEqual(response.status_code, 401)


@override_settings(CACHES=THROTTLE_CACHES)
class ThrottleTests(APITestCase):
    def setUp(self):
        cache.clear()

    def tearDown(self):
        cache.clear()

    def assert_throttled(self, response):
        self.assertEqual(response.status_code, 429)
        self.assertIn("detail", response.data)
        self.assertTrue(
            str(response.data["detail"]).startswith("Request was throttled")
        )

    def test_login_scope_throttles_failed_attempts(self):
        User.objects.create_user(username="buyer", password="S3curePass!")
        limit = throttle_limit("login")

        for attempt in range(limit):
            response = self.client.post(
                LOGIN_URL, {"username": "buyer", "password": "wrong"}
            )
            self.assertEqual(response.status_code, 401, f"attempt {attempt + 1}")

        throttled = self.client.post(
            LOGIN_URL, {"username": "buyer", "password": "wrong"}
        )
        self.assert_throttled(throttled)

    def test_login_scope_throttles_before_a_valid_login(self):
        User.objects.create_user(username="buyer", password="S3curePass!")

        for _ in range(throttle_limit("login")):
            self.client.post(LOGIN_URL, {"username": "buyer", "password": "wrong"})

        throttled = self.client.post(
            LOGIN_URL, {"username": "buyer", "password": "S3curePass!"}
        )

        self.assert_throttled(throttled)
        self.assertNotIn("access_token", throttled.cookies)

    def test_register_scope_throttles_after_configured_requests(self):
        limit = throttle_limit("register")
        payload = {
            "username": "newbuyer",
            "email": "b@example.com",
            "password": "S3curePass!",
        }

        created = self.client.post(REGISTER_URL, payload)
        self.assertEqual(created.status_code, 201)
        for _ in range(limit - 1):
            duplicate = self.client.post(REGISTER_URL, payload)
            self.assertEqual(duplicate.status_code, 400)

        throttled = self.client.post(REGISTER_URL, payload)

        self.assert_throttled(throttled)
        self.assertEqual(User.objects.count(), 1)

    def test_refresh_scope_throttles_after_configured_requests(self):
        User.objects.create_user(
            username="buyer", email="b@example.com", password="S3curePass!"
        )
        login = self.client.post(
            LOGIN_URL, {"username": "buyer", "password": "S3curePass!"}
        )
        self.assertEqual(login.status_code, 200)
        limit = throttle_limit("refresh")

        for attempt in range(limit):
            response = self.client.post(REFRESH_URL)
            self.assertEqual(response.status_code, 200, f"attempt {attempt + 1}")

        throttled = self.client.post(REFRESH_URL)
        self.assert_throttled(throttled)

    def test_anonymous_requests_throttle_at_anon_rate(self):
        limit = throttle_limit("anon")

        for attempt in range(limit):
            response = self.client.get(CATEGORIES_URL)
            self.assertEqual(response.status_code, 200, f"attempt {attempt + 1}")

        throttled = self.client.get(CATEGORIES_URL)
        self.assert_throttled(throttled)

    def test_authenticated_requests_throttle_at_user_rate(self):
        buyer = User.objects.create_user(username="buyer", password="pw")
        self.client.force_authenticate(buyer)
        limit = throttle_limit("user")

        for attempt in range(limit):
            response = self.client.get(CATEGORIES_URL)
            self.assertEqual(response.status_code, 200, f"attempt {attempt + 1}")

        throttled = self.client.get(CATEGORIES_URL)
        self.assert_throttled(throttled)

    def test_login_limit_is_per_username(self):
        User.objects.create_user(username="alice", password="S3curePass!")
        User.objects.create_user(username="bob", password="S3curePass!")

        for attempt in range(throttle_limit("login")):
            response = self.client.post(
                LOGIN_URL, {"username": "alice", "password": "wrong"}
            )
            self.assertEqual(response.status_code, 401, f"attempt {attempt + 1}")

        throttled = self.client.post(
            LOGIN_URL, {"username": "alice", "password": "S3curePass!"}
        )
        self.assert_throttled(throttled)

        other = self.client.post(
            LOGIN_URL, {"username": "bob", "password": "S3curePass!"}
        )
        self.assertEqual(other.status_code, 200)
        self.assertIn("access_token", other.cookies)

    def test_login_username_bucket_ignores_case_and_whitespace(self):
        User.objects.create_user(username="alice", password="S3curePass!")
        variants = ("alice", "ALICE", " alice ", "Alice\t", "aLiCe")
        limit = throttle_limit("login")

        for attempt in range(limit):
            variant = variants[attempt % len(variants)]
            response = self.client.post(
                LOGIN_URL, {"username": variant, "password": "wrong"}
            )
            self.assertEqual(response.status_code, 401, f"attempt {attempt + 1}")

        throttled = self.client.post(
            LOGIN_URL, {"username": "alice", "password": "S3curePass!"}
        )
        self.assert_throttled(throttled)

    def test_spoofed_forwarded_for_does_not_bypass_login_limit(self):
        User.objects.create_user(username="alice", password="S3curePass!")

        for attempt in range(throttle_limit("login")):
            response = self.client.post(
                LOGIN_URL,
                {"username": "alice", "password": "wrong"},
                HTTP_X_FORWARDED_FOR=f"203.0.113.{attempt + 1}",
            )
            self.assertEqual(response.status_code, 401, f"attempt {attempt + 1}")

        throttled = self.client.post(
            LOGIN_URL,
            {"username": "alice", "password": "S3curePass!"},
            HTTP_X_FORWARDED_FOR="198.51.100.99",
        )
        self.assert_throttled(throttled)

    def test_spoofed_forwarded_for_does_not_bypass_register_limit(self):
        payload = {
            "username": "newbuyer",
            "email": "b@example.com",
            "password": "S3curePass!",
        }
        limit = throttle_limit("register")

        created = self.client.post(
            REGISTER_URL, payload, HTTP_X_FORWARDED_FOR="203.0.113.1"
        )
        self.assertEqual(created.status_code, 201)
        for attempt in range(limit - 1):
            duplicate = self.client.post(
                REGISTER_URL,
                payload,
                HTTP_X_FORWARDED_FOR=f"203.0.113.{attempt + 2}",
            )
            self.assertEqual(duplicate.status_code, 400, f"attempt {attempt + 1}")

        throttled = self.client.post(
            REGISTER_URL, payload, HTTP_X_FORWARDED_FOR="198.51.100.99"
        )

        self.assert_throttled(throttled)
        self.assertEqual(User.objects.count(), 1)

        other = self.client.post(
            REGISTER_URL,
            {
                "username": "another",
                "email": "a@example.com",
                "password": "S3curePass!",
            },
            HTTP_X_FORWARDED_FOR="198.51.100.99",
        )
        self.assertEqual(other.status_code, 201)
        self.assertTrue(User.objects.filter(username="another").exists())

    def test_refresh_limit_is_per_refresh_cookie(self):
        User.objects.create_user(username="alice", password="S3curePass!")
        User.objects.create_user(username="bob", password="S3curePass!")
        alice = APIClient()
        bob = APIClient()
        self.assertEqual(
            alice.post(
                LOGIN_URL, {"username": "alice", "password": "S3curePass!"}
            ).status_code,
            200,
        )
        self.assertEqual(
            bob.post(
                LOGIN_URL, {"username": "bob", "password": "S3curePass!"}
            ).status_code,
            200,
        )

        for attempt in range(throttle_limit("refresh")):
            response = alice.post(REFRESH_URL)
            self.assertEqual(response.status_code, 200, f"attempt {attempt + 1}")

        self.assert_throttled(alice.post(REFRESH_URL))

        other = bob.post(REFRESH_URL)
        self.assertEqual(other.status_code, 200)
        self.assertIn("access_token", other.cookies)

    def test_refresh_without_cookie_is_not_throttled(self):
        client = APIClient()

        for attempt in range(throttle_limit("refresh") + 1):
            response = client.post(REFRESH_URL)
            self.assertEqual(response.status_code, 401, f"attempt {attempt + 1}")

    def test_login_malformed_bodies_are_401_then_429(self):
        limit = throttle_limit("login")
        bodies = (
            [],
            "x",
            1,
            None,
            {},
            {"username": ""},
            {"username": "   "},
            {"username": 123, "password": "x"},
        )
        for body in bodies:
            with self.subTest(body=body):
                cache.clear()
                for attempt in range(limit):
                    response = self.client.post(LOGIN_URL, body, format="json")
                    self.assertEqual(
                        response.status_code, 401, f"attempt {attempt + 1}"
                    )
                    self.assertIn("detail", response.data)
                    self.assertNotIn("access_token", response.cookies)
                throttled = self.client.post(LOGIN_URL, body, format="json")
                self.assert_throttled(throttled)

    def test_login_malformed_bodies_share_one_bucket(self):
        for attempt in range(throttle_limit("login")):
            response = self.client.post(LOGIN_URL, {}, format="json")
            self.assertEqual(response.status_code, 401, f"attempt {attempt + 1}")
        throttled = self.client.post(LOGIN_URL, {"username": "   "}, format="json")
        self.assert_throttled(throttled)

    def test_register_malformed_bodies_are_400_then_429(self):
        limit = throttle_limit("register")
        bodies = (
            [],
            "x",
            1,
            None,
            {},
            {"username": ""},
            {"username": "   "},
            {"username": 123, "password": "x"},
        )
        for body in bodies:
            with self.subTest(body=body):
                cache.clear()
                for attempt in range(limit):
                    response = self.client.post(REGISTER_URL, body, format="json")
                    self.assertEqual(
                        response.status_code, 400, f"attempt {attempt + 1}"
                    )
                throttled = self.client.post(REGISTER_URL, body, format="json")
                self.assert_throttled(throttled)
        self.assertEqual(User.objects.count(), 0)

    def test_register_malformed_bodies_share_one_bucket(self):
        for attempt in range(throttle_limit("register")):
            response = self.client.post(REGISTER_URL, {}, format="json")
            self.assertEqual(response.status_code, 400, f"attempt {attempt + 1}")
        throttled = self.client.post(
            REGISTER_URL, {"username": 123, "password": "x"}, format="json"
        )
        self.assert_throttled(throttled)

    def test_login_ignores_exhausted_global_anonymous_bucket(self):
        User.objects.create_user(username="alice", password="S3curePass!")

        for attempt in range(throttle_limit("anon")):
            response = self.client.get(CATEGORIES_URL)
            self.assertEqual(response.status_code, 200, f"attempt {attempt + 1}")
        self.assert_throttled(self.client.get(CATEGORIES_URL))

        login = self.client.post(
            LOGIN_URL, {"username": "alice", "password": "S3curePass!"}
        )
        self.assertEqual(login.status_code, 200)
        self.assertIn("access_token", login.cookies)

    def test_refresh_ignores_exhausted_global_anonymous_bucket(self):
        User.objects.create_user(username="alice", password="S3curePass!")
        self.assertEqual(
            self.client.post(
                LOGIN_URL, {"username": "alice", "password": "S3curePass!"}
            ).status_code,
            200,
        )

        anonymous = APIClient()
        for attempt in range(throttle_limit("anon")):
            response = anonymous.get(CATEGORIES_URL)
            self.assertEqual(response.status_code, 200, f"attempt {attempt + 1}")
        self.assert_throttled(anonymous.get(CATEGORIES_URL))

        refreshed = self.client.post(REFRESH_URL)
        self.assertEqual(refreshed.status_code, 200)
        self.assertIn("access_token", refreshed.cookies)


class VendorStaffModelTests(TestCase):
    def setUp(self):
        self.seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )
        self.staff = User.objects.create_user(username="staff", password="pw")

    def test_membership_create_and_str(self):
        membership = VendorStaff.objects.create(
            seller=self.seller,
            user=self.staff,
            permissions=["manage_products"],
        )

        self.assertEqual(str(membership), "staff (staff of seller)")
        self.assertEqual(list(self.seller.vendor_staff.all()), [membership])
        self.assertEqual(self.staff.vendor_staff_membership, membership)
        self.assertIsNotNone(membership.created_at)

    def test_user_can_belong_to_only_one_vendor(self):
        VendorStaff.objects.create(seller=self.seller, user=self.staff)
        other_seller = User.objects.create_user(
            username="other", password="pw", is_seller=True
        )

        with self.assertRaises(IntegrityError), transaction.atomic():
            VendorStaff.objects.create(seller=other_seller, user=self.staff)

    def test_deleting_seller_or_staff_user_deletes_membership(self):
        membership = VendorStaff.objects.create(seller=self.seller, user=self.staff)
        self.staff.delete()
        self.assertFalse(VendorStaff.objects.filter(pk=membership.pk).exists())

        staff = User.objects.create_user(username="staff2", password="pw")
        membership = VendorStaff.objects.create(seller=self.seller, user=staff)
        self.seller.delete()
        self.assertFalse(VendorStaff.objects.filter(pk=membership.pk).exists())

    def test_default_permissions_are_not_shared(self):
        first = VendorStaff.objects.create(seller=self.seller, user=self.staff)
        self.assertEqual(first.permissions, [])
        first.permissions.append("manage_products")
        first.save()

        second_staff = User.objects.create_user(username="staff2", password="pw")
        second = VendorStaff.objects.create(seller=self.seller, user=second_staff)
        self.assertEqual(second.permissions, [])


class VendorStaffHelperTests(TestCase):
    def setUp(self):
        self.seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )
        self.other_seller = User.objects.create_user(
            username="other", password="pw", is_seller=True
        )
        self.buyer = User.objects.create_user(username="buyer", password="pw")
        self.admin = User.objects.create_user(
            username="admin", password="pw", is_staff=True
        )
        self.staff = User.objects.create_user(username="staff", password="pw")
        self.anonymous = SimpleNamespace(is_authenticated=False)

    def test_seller_acts_for_self_in_every_permission(self):
        for permission in ("manage_products", "manage_orders"):
            with self.subTest(permission=permission):
                self.assertEqual(acting_seller(self.seller, permission), self.seller)
        self.assertEqual(vendor_staff_permissions(self.seller), [])

    def test_buyer_admin_and_anonymous_get_nothing(self):
        for user in (self.buyer, self.admin, self.anonymous):
            with self.subTest(user=user):
                self.assertIsNone(acting_seller(user, "manage_products"))
                self.assertEqual(vendor_staff_permissions(user), [])

    def test_staff_gets_only_their_vendors_granted_permissions(self):
        VendorStaff.objects.create(
            seller=self.seller,
            user=self.staff,
            permissions=["manage_products"],
        )

        self.assertEqual(acting_seller(self.staff, "manage_products"), self.seller)
        self.assertIsNone(acting_seller(self.staff, "manage_orders"))
        self.assertEqual(vendor_staff_permissions(self.staff), ["manage_products"])

    def test_permissions_are_normalized_and_unknown_ones_ignored(self):
        VendorStaff.objects.create(
            seller=self.seller,
            user=self.staff,
            permissions=["manage_orders", "manage_products", "manage_orders"],
        )

        self.assertEqual(
            vendor_staff_permissions(self.staff),
            ["manage_products", "manage_orders"],
        )
        self.assertEqual(acting_seller(self.staff, "manage_orders"), self.seller)

    def test_unknown_stored_permission_grants_nothing(self):
        VendorStaff.objects.create(
            seller=self.seller, user=self.staff, permissions=["bogus"]
        )

        self.assertIsNone(acting_seller(self.staff, "manage_products"))
        self.assertEqual(vendor_staff_permissions(self.staff), [])

    def test_revoked_or_inactive_vendor_grants_nothing(self):
        VendorStaff.objects.create(
            seller=self.seller,
            user=self.staff,
            permissions=["manage_products", "manage_orders"],
        )
        for changes in ({"is_seller": False}, {"is_active": False}):
            with self.subTest(changes=changes):
                self.seller.is_seller = True
                self.seller.is_active = True
                self.seller.save()
                for field, value in changes.items():
                    setattr(self.seller, field, value)
                self.seller.save()
                for permission in ("manage_products", "manage_orders"):
                    self.assertIsNone(acting_seller(self.staff, permission))
                self.assertEqual(vendor_staff_permissions(self.staff), [])

    def test_seller_with_stale_membership_still_acts_for_self(self):
        VendorStaff.objects.create(
            seller=self.other_seller,
            user=self.seller,
            permissions=["manage_products"],
        )

        self.assertEqual(acting_seller(self.seller, "manage_orders"), self.seller)
        self.assertEqual(vendor_staff_permissions(self.seller), [])


class VendorStaffPermissionClassTests(TestCase):
    def setUp(self):
        self.buyer = User.objects.create_user(username="buyer", password="x")
        self.seller = User.objects.create_user(
            username="seller", password="x", is_seller=True
        )
        self.other_seller = User.objects.create_user(
            username="other-seller", password="x", is_seller=True
        )
        self.admin = User.objects.create_user(
            username="admin", password="x", is_staff=True
        )
        self.anonymous = SimpleNamespace(is_authenticated=False, id=None)
        self.product_staff = User.objects.create_user(
            username="product-staff", password="x"
        )
        self.orders_staff = User.objects.create_user(
            username="orders-staff", password="x"
        )
        self.empty_staff = User.objects.create_user(
            username="empty-staff", password="x"
        )
        self.other_product_staff = User.objects.create_user(
            username="other-product-staff", password="x"
        )
        VendorStaff.objects.create(
            seller=self.seller,
            user=self.product_staff,
            permissions=["manage_products"],
        )
        VendorStaff.objects.create(
            seller=self.seller,
            user=self.orders_staff,
            permissions=["manage_orders"],
        )
        VendorStaff.objects.create(
            seller=self.seller, user=self.empty_staff, permissions=[]
        )
        VendorStaff.objects.create(
            seller=self.other_seller,
            user=self.other_product_staff,
            permissions=["manage_products"],
        )

    def request(self, user, method="POST"):
        return SimpleNamespace(user=user, method=method)

    def test_can_manage_products(self):
        permission = CanManageProducts()
        for user in (
            self.seller,
            self.product_staff,
            self.other_product_staff,
        ):
            with self.subTest(user=user.username):
                self.assertTrue(permission.has_permission(self.request(user), None))
        for user in (
            self.anonymous,
            self.buyer,
            self.admin,
            self.orders_staff,
            self.empty_staff,
        ):
            with self.subTest(user=user):
                self.assertFalse(permission.has_permission(self.request(user), None))

    def test_can_manage_orders(self):
        permission = CanManageOrders()
        for user in (self.seller, self.orders_staff):
            with self.subTest(user=user.username):
                self.assertTrue(permission.has_permission(self.request(user), None))
        for user in (
            self.anonymous,
            self.buyer,
            self.admin,
            self.product_staff,
            self.empty_staff,
        ):
            with self.subTest(user=user):
                self.assertFalse(permission.has_permission(self.request(user), None))

    def test_is_seller_or_read_only_allows_public_reads(self):
        permission = IsSellerOrReadOnly()
        for user in (
            self.anonymous,
            self.buyer,
            self.admin,
            self.product_staff,
            self.orders_staff,
        ):
            for method in ("GET", "HEAD", "OPTIONS"):
                with self.subTest(user=user, method=method):
                    self.assertTrue(
                        permission.has_permission(self.request(user, method), None)
                    )

    def test_is_seller_or_read_only_writes_need_product_permission(self):
        permission = IsSellerOrReadOnly()
        for user in (self.seller, self.product_staff, self.other_product_staff):
            with self.subTest(user=user.username):
                self.assertTrue(
                    permission.has_permission(self.request(user, "PATCH"), None)
                )
        for user in (
            self.anonymous,
            self.buyer,
            self.admin,
            self.orders_staff,
            self.empty_staff,
        ):
            with self.subTest(user=user):
                self.assertFalse(
                    permission.has_permission(self.request(user, "POST"), None)
                )

    def test_is_seller_or_read_only_object_belongs_to_acting_vendor(self):
        permission = IsSellerOrReadOnly()
        own = SimpleNamespace(seller_id=self.seller.id)
        other = SimpleNamespace(seller_id=self.other_seller.id)

        for user, target in (
            (self.seller, own),
            (self.product_staff, own),
            (self.other_product_staff, other),
        ):
            with self.subTest(user=user.username):
                self.assertTrue(
                    permission.has_object_permission(
                        self.request(user, "PATCH"), None, target
                    )
                )
        for user, target in (
            (self.product_staff, other),
            (self.other_product_staff, own),
            (self.seller, other),
            (self.orders_staff, own),
            (self.empty_staff, own),
            (self.buyer, own),
            (self.admin, own),
        ):
            with self.subTest(user=user):
                self.assertFalse(
                    permission.has_object_permission(
                        self.request(user, "PATCH"), None, target
                    )
                )
        for user in (self.anonymous, self.buyer, self.orders_staff):
            with self.subTest(safe_user=user):
                self.assertTrue(
                    permission.has_object_permission(
                        self.request(user, "GET"), None, own
                    )
                )


class VendorStaffApiTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.seller = User.objects.create_user(
            username="seller", password="pw", is_seller=True
        )
        cls.other_seller = User.objects.create_user(
            username="other", password="pw", is_seller=True
        )
        cls.buyer = User.objects.create_user(username="buyer", password="pw")
        cls.admin = User.objects.create_user(
            username="admin", password="pw", is_staff=True
        )
        cls.target = User.objects.create_user(username="target", password="pw")
        cls.second = User.objects.create_user(username="second", password="pw")
        cls.free_user = User.objects.create_user(username="free", password="pw")
        cls.inactive = User.objects.create_user(
            username="inactive", password="pw", is_active=False
        )
        cls.seller_target = User.objects.create_user(
            username="seller-target", password="pw", is_seller=True
        )
        cls.admin_target = User.objects.create_user(
            username="admin-target", password="pw", is_staff=True
        )

    def setUp(self):
        self.membership = VendorStaff.objects.create(
            seller=self.seller,
            user=self.target,
            permissions=["manage_products"],
        )
        self.second_membership = VendorStaff.objects.create(
            seller=self.seller,
            user=self.second,
            permissions=["manage_orders"],
        )
        self.other_vendor_membership = VendorStaff.objects.create(
            seller=self.other_seller,
            user=User.objects.create_user(username="other-staff", password="pw"),
            permissions=["manage_products"],
        )
        self.vendor_staff = User.objects.create_user(
            username="vendor-staff", password="pw"
        )
        VendorStaff.objects.create(
            seller=self.seller,
            user=self.vendor_staff,
            permissions=["manage_products", "manage_orders"],
        )
        self.list_url = reverse("seller-staff-list")
        self.own_detail_url = reverse("seller-staff-detail", args=[self.membership.id])
        self.other_detail_url = reverse(
            "seller-staff-detail", args=[self.other_vendor_membership.id]
        )

    def test_anonymous_is_401(self):
        self.assertEqual(self.list_url, "/api/seller/staff/")
        self.assertEqual(self.client.get(self.list_url).status_code, 401)
        self.assertEqual(
            self.client.post(
                self.list_url,
                {"username": "free", "permissions": ["manage_products"]},
                format="json",
            ).status_code,
            401,
        )
        self.assertEqual(
            self.client.patch(
                self.own_detail_url, {"permissions": ["manage_orders"]}, format="json"
            ).status_code,
            401,
        )
        self.assertEqual(self.client.delete(self.own_detail_url).status_code, 401)

    def test_buyer_admin_and_staff_cannot_manage_staff(self):
        payload = {"username": "free", "permissions": ["manage_products"]}
        for user in (self.buyer, self.admin, self.vendor_staff):
            with self.subTest(user=user.username):
                self.client.force_authenticate(user)
                self.assertEqual(self.client.get(self.list_url).status_code, 403)
                self.assertEqual(
                    self.client.post(self.list_url, payload, format="json").status_code,
                    403,
                )
                self.assertEqual(
                    self.client.patch(
                        self.own_detail_url,
                        {"permissions": ["manage_orders"]},
                        format="json",
                    ).status_code,
                    403,
                )
                self.assertEqual(
                    self.client.delete(self.own_detail_url).status_code, 403
                )
        self.assertFalse(VendorStaff.objects.filter(user=self.free_user).exists())

    def test_seller_lists_only_own_staff(self):
        self.client.force_authenticate(self.seller)

        response = self.client.get(self.list_url)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 3)
        self.assertEqual(
            {row["username"] for row in response.data["results"]},
            {"target", "second", "vendor-staff"},
        )
        for row in response.data["results"]:
            self.assertEqual(set(row), {"id", "username", "permissions", "created_at"})

    def test_seller_creates_staff_with_normalized_permissions(self):
        self.client.force_authenticate(self.seller)

        response = self.client.post(
            self.list_url,
            {
                "username": "  free  ",
                "permissions": ["manage_orders", "manage_products", "manage_orders"],
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(
            set(response.data), {"id", "username", "permissions", "created_at"}
        )
        self.assertEqual(response.data["username"], "free")
        self.assertEqual(
            response.data["permissions"], ["manage_products", "manage_orders"]
        )
        membership = VendorStaff.objects.get(user=self.free_user)
        self.assertEqual(membership.seller, self.seller)
        self.assertEqual(membership.permissions, ["manage_products", "manage_orders"])

    def test_create_username_validation_errors(self):
        self.client.force_authenticate(self.seller)
        cases = (
            ("nobody", "No active account with this username."),
            ("inactive", "No active account with this username."),
            ("seller", "You cannot add yourself as staff."),
            ("seller-target", "Seller accounts cannot be added as staff."),
            ("admin-target", "Admin accounts cannot be added as staff."),
            ("target", "This account is already staff."),
            ("other-staff", "This account is already staff."),
        )
        for username, message in cases:
            with self.subTest(username=username):
                response = self.client.post(
                    self.list_url,
                    {"username": username, "permissions": ["manage_products"]},
                    format="json",
                )
                self.assertEqual(response.status_code, 400)
                self.assertIn("username", response.data)
                self.assertIn(message, str(response.data["username"]))

        for username in ("", "   "):
            with self.subTest(username=username):
                response = self.client.post(
                    self.list_url,
                    {"username": username, "permissions": ["manage_products"]},
                    format="json",
                )
                self.assertEqual(response.status_code, 400)
                self.assertIn("username", response.data)
        missing = self.client.post(
            self.list_url, {"permissions": ["manage_products"]}, format="json"
        )
        self.assertEqual(missing.status_code, 400)
        self.assertIn("username", missing.data)

    def test_create_permissions_validation_errors(self):
        self.client.force_authenticate(self.seller)
        for permissions in (
            [],
            ["manage_orders", "bogus"],
            "manage_products",
            {"manage_products": True},
            [1],
            [None],
        ):
            with self.subTest(permissions=permissions):
                response = self.client.post(
                    self.list_url,
                    {"username": "free", "permissions": permissions},
                    format="json",
                )
                self.assertEqual(response.status_code, 400)
                self.assertIn("permissions", response.data)
        missing = self.client.post(self.list_url, {"username": "free"}, format="json")
        self.assertEqual(missing.status_code, 400)
        self.assertIn("permissions", missing.data)

        empty = self.client.post(
            self.list_url, {"username": "free", "permissions": []}, format="json"
        )
        self.assertIn("Choose at least one permission.", str(empty.data["permissions"]))
        unknown = self.client.post(
            self.list_url, {"username": "free", "permissions": ["bogus"]}, format="json"
        )
        self.assertIn("Unknown permission.", str(unknown.data["permissions"]))
        self.assertFalse(VendorStaff.objects.filter(user=self.free_user).exists())

    def test_create_race_on_membership_is_400(self):
        self.client.force_authenticate(self.seller)

        with mock.patch(
            "accounts.serializers.VendorStaff.objects.create",
            side_effect=IntegrityError,
        ):
            response = self.client.post(
                self.list_url,
                {"username": "free", "permissions": ["manage_products"]},
                format="json",
            )

        self.assertEqual(response.status_code, 400)
        self.assertIn("username", response.data)
        self.assertIn("This account is already staff.", str(response.data["username"]))
        self.assertFalse(VendorStaff.objects.filter(user=self.free_user).exists())

    def test_patch_normalizes_permissions_and_delete_removes_membership(self):
        self.client.force_authenticate(self.seller)

        response = self.client.patch(
            self.own_detail_url,
            {"permissions": ["manage_orders", "manage_products", "manage_orders"]},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            set(response.data), {"id", "username", "permissions", "created_at"}
        )
        self.assertEqual(
            response.data["permissions"], ["manage_products", "manage_orders"]
        )
        self.membership.refresh_from_db()
        self.assertEqual(
            self.membership.permissions, ["manage_products", "manage_orders"]
        )

        invalid = self.client.patch(
            self.own_detail_url, {"permissions": []}, format="json"
        )
        self.assertEqual(invalid.status_code, 400)
        self.assertIn("permissions", invalid.data)

        delete = self.client.delete(self.own_detail_url)
        self.assertEqual(delete.status_code, 204)
        self.assertFalse(VendorStaff.objects.filter(pk=self.membership.pk).exists())

    def test_other_vendors_staff_is_404(self):
        self.client.force_authenticate(self.seller)

        patch = self.client.patch(
            self.other_detail_url, {"permissions": ["manage_orders"]}, format="json"
        )
        delete = self.client.delete(self.other_detail_url)

        self.assertEqual(patch.status_code, 404)
        self.assertEqual(delete.status_code, 404)
        self.other_vendor_membership.refresh_from_db()
        self.assertEqual(self.other_vendor_membership.permissions, ["manage_products"])

    def test_permission_changes_and_delete_apply_to_existing_session(self):
        staff_client = APIClient()
        login = staff_client.post(LOGIN_URL, {"username": "target", "password": "pw"})
        self.assertEqual(login.status_code, 200)
        self.assertEqual(
            staff_client.get(ME_URL).data["staff_permissions"], ["manage_products"]
        )

        self.client.force_authenticate(self.seller)
        updated = self.client.patch(
            self.own_detail_url, {"permissions": ["manage_orders"]}, format="json"
        )
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(
            staff_client.get(ME_URL).data["staff_permissions"], ["manage_orders"]
        )

        deleted = self.client.delete(self.own_detail_url)
        self.assertEqual(deleted.status_code, 204)
        self.assertEqual(staff_client.get(ME_URL).data["staff_permissions"], [])

    def test_revoked_permissions_and_removed_staff_apply_to_the_next_request(self):
        category = Category.objects.create(name="Produce", slug="produce")
        product = Product.objects.create(
            seller=self.seller,
            category=category,
            name="Apples",
            price=Decimal("12.50"),
            stock=5,
        )
        staff_client = APIClient()
        login = staff_client.post(LOGIN_URL, {"username": "target", "password": "pw"})
        self.assertEqual(login.status_code, 200)

        mine = staff_client.get("/api/products/mine/")
        self.assertEqual(mine.status_code, 200)
        self.assertEqual([row["id"] for row in mine.data["results"]], [product.id])
        self.assertEqual(staff_client.get("/api/seller/orders/").status_code, 403)
        self.assertEqual(staff_client.get("/api/seller/overview/").status_code, 403)
        self.assertEqual(staff_client.get("/api/seller/staff/").status_code, 403)

        self.client.force_authenticate(self.seller)
        updated = self.client.patch(
            self.own_detail_url, {"permissions": ["manage_orders"]}, format="json"
        )
        self.assertEqual(updated.status_code, 200)

        self.assertEqual(staff_client.get("/api/products/mine/").status_code, 403)
        self.assertEqual(
            staff_client.post(
                f"/api/products/{product.id}/stock/", {"stock": 1}, format="json"
            ).status_code,
            403,
        )
        self.assertEqual(staff_client.get("/api/seller/orders/").status_code, 200)

        removed = self.client.delete(self.own_detail_url)
        self.assertEqual(removed.status_code, 204)

        self.assertEqual(staff_client.get("/api/seller/orders/").status_code, 403)
        self.assertEqual(staff_client.get(ME_URL).data["staff_permissions"], [])

    def test_cross_site_create_is_403(self):
        self.client.force_authenticate(self.seller)

        response = self.client.post(
            self.list_url,
            {"username": "free", "permissions": ["manage_products"]},
            format="json",
            HTTP_ORIGIN="http://evil.example",
        )

        self.assertEqual(response.status_code, 403)
        self.assertFalse(VendorStaff.objects.filter(user=self.free_user).exists())
