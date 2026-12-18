from types import SimpleNamespace

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.permissions import IsAdminUser
from rest_framework.test import APIClient, APITestCase

from .permissions import IsSeller, IsSellerOrReadOnly

User = get_user_model()

REGISTER_URL = "/api/auth/register/"
LOGIN_URL = "/api/auth/login/"
REFRESH_URL = "/api/auth/refresh/"
LOGOUT_URL = "/api/auth/logout/"
ME_URL = "/api/auth/me/"

USER_FIELDS = {"id", "username", "email", "is_seller", "is_staff"}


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
        self.assertIn("is_seller", model_admin.list_filter)
        fieldset_fields = [
            field for _, options in model_admin.fieldsets for field in options["fields"]
        ]
        self.assertIn("is_seller", fieldset_fields)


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


class LogoutTests(APITestCase):
    def test_logout_clears_cookies_and_deauthenticates(self):
        User.objects.create_user(username="buyer", password="S3curePass!")
        self.client.post(LOGIN_URL, {"username": "buyer", "password": "S3curePass!"})

        response = self.client.post(LOGOUT_URL)
        self.assertEqual(response.status_code, 204)
        for name in ("access_token", "refresh_token"):
            self.assertEqual(response.cookies[name].value, "")
        self.assertEqual(self.client.get(ME_URL).status_code, 401)


class PermissionTests(TestCase):
    def setUp(self):
        self.buyer = User.objects.create_user(username="buyer", password="x")
        self.seller = User.objects.create_user(
            username="seller", password="x", is_seller=True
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

    def test_seller_or_read_only_denies_buyer_unsafe(self):
        permission = IsSellerOrReadOnly()
        self.assertFalse(
            permission.has_permission(self.request(self.buyer, "POST"), None)
        )

    def test_seller_or_read_only_allows_seller_unsafe(self):
        permission = IsSellerOrReadOnly()
        self.assertTrue(
            permission.has_permission(self.request(self.seller, "POST"), None)
        )

    def test_object_permission_allows_owner_and_denies_other_seller(self):
        permission = IsSellerOrReadOnly()
        own = SimpleNamespace(seller_id=self.seller.id)
        other = SimpleNamespace(seller_id=self.buyer.id)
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
                self.request(self.buyer, "GET"), None, other
            )
        )
