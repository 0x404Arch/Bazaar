import os
import subprocess
import sys

from django.conf import settings
from django.test import SimpleTestCase
from django.urls import reverse
from rest_framework.test import APITestCase

EXPECTED_PATHS = {
    "/api/auth/login/",
    "/api/auth/me/",
    "/api/products/",
    "/api/categories/",
    "/api/orders/",
    "/api/seller/orders/{id}/status/",
    "/api/seller/overview/",
    "/api/seller/staff/",
    "/api/delivery-settings/",
}


class SchemaTests(APITestCase):
    def get_schema(self):
        url = reverse("schema")
        response = self.client.get(url, HTTP_ACCEPT="application/json")
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_schema_returns_openapi_3_json(self):
        schema = self.get_schema()
        self.assertIn("openapi", schema)
        self.assertTrue(schema["openapi"].startswith("3."))

    def test_schema_contains_expected_paths_and_excludes_doc_paths(self):
        paths = self.get_schema()["paths"]
        for path in EXPECTED_PATHS:
            self.assertIn(path, paths)
        self.assertNotIn("/api/schema/", paths)
        self.assertNotIn("/api/schema/swagger-ui/", paths)

    def test_schema_documents_cookie_auth_security_scheme(self):
        schema = self.get_schema()
        self.assertEqual(
            schema["components"]["securitySchemes"]["cookieAuth"],
            {"type": "apiKey", "in": "cookie", "name": "access_token"},
        )

    def test_schema_ignores_invalid_access_token_cookie(self):
        self.client.cookies["access_token"] = "not-a-valid-token"
        response = self.client.get(reverse("schema"), HTTP_ACCEPT="application/json")
        self.assertEqual(response.status_code, 200)
        self.assertIn("openapi", response.json())


class SwaggerUITests(APITestCase):
    def test_swagger_ui_page_loads(self):
        response = self.client.get(reverse("swagger-ui"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "swagger-ui")


class SettingsSecurityTests(SimpleTestCase):
    """Import config.settings in a fresh process to test import-time checks."""

    SECRET_KEY = "a-fresh-secret-key"
    POSTGRES_PASSWORD = "a-fresh-password"

    def import_settings(self, **env):
        child_env = os.environ.copy()
        for name in ("SECRET_KEY", "POSTGRES_PASSWORD", "DEBUG", "COOKIE_SECURE"):
            child_env.pop(name, None)
        child_env.update(
            {key: value for key, value in env.items() if value is not None}
        )
        return subprocess.run(
            [
                sys.executable,
                "-c",
                "from config import settings; print(settings.COOKIE_SECURE)",
            ],
            cwd=settings.BASE_DIR,
            check=False,
            env=child_env,
            capture_output=True,
            text=True,
        )

    def assert_rejected(self, result, message):
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(message, result.stderr)

    def assert_cookie_secure(self, result, expected):
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.strip(), str(expected))

    def test_placeholder_secret_key_is_rejected(self):
        for debug in (None, "1", "0"):
            with self.subTest(debug=debug):
                result = self.import_settings(
                    SECRET_KEY="dev-insecure-secret-key-change-in-production",
                    POSTGRES_PASSWORD=self.POSTGRES_PASSWORD,
                    DEBUG=debug,
                )
                self.assert_rejected(result, "SECRET_KEY is the old example value")

    def test_missing_secret_key_is_rejected(self):
        for secret_key in (None, ""):
            with self.subTest(secret_key=secret_key):
                result = self.import_settings(
                    SECRET_KEY=secret_key, POSTGRES_PASSWORD=self.POSTGRES_PASSWORD
                )
                self.assert_rejected(
                    result, "SECRET_KEY environment variable is not set"
                )

    def test_missing_postgres_password_is_rejected(self):
        for debug in (None, "1", "0"):
            for password in (None, ""):
                with self.subTest(debug=debug, password=password):
                    result = self.import_settings(
                        SECRET_KEY=self.SECRET_KEY,
                        POSTGRES_PASSWORD=password,
                        DEBUG=debug,
                    )
                    self.assert_rejected(
                        result, "POSTGRES_PASSWORD environment variable is not set"
                    )
                    self.assertNotIn("insecure example value", result.stderr)

    def test_example_postgres_password_is_rejected_in_production(self):
        for debug in (None, "0"):
            with self.subTest(debug=debug):
                result = self.import_settings(
                    SECRET_KEY=self.SECRET_KEY,
                    POSTGRES_PASSWORD="bazaar",
                    DEBUG=debug,
                )
                self.assert_rejected(
                    result, "POSTGRES_PASSWORD is the insecure example value"
                )

    def test_example_postgres_password_is_allowed_when_debug(self):
        result = self.import_settings(
            SECRET_KEY=self.SECRET_KEY, POSTGRES_PASSWORD="bazaar", DEBUG="1"
        )
        self.assert_cookie_secure(result, False)

    def test_cookie_secure_defaults_to_true_in_production(self):
        result = self.import_settings(
            SECRET_KEY=self.SECRET_KEY, POSTGRES_PASSWORD=self.POSTGRES_PASSWORD
        )
        self.assert_cookie_secure(result, True)

    def test_cookie_secure_defaults_to_false_when_debug(self):
        result = self.import_settings(
            SECRET_KEY=self.SECRET_KEY,
            POSTGRES_PASSWORD=self.POSTGRES_PASSWORD,
            DEBUG="1",
        )
        self.assert_cookie_secure(result, False)

    def test_explicit_cookie_secure_false_overrides_production_default(self):
        result = self.import_settings(
            SECRET_KEY=self.SECRET_KEY,
            POSTGRES_PASSWORD=self.POSTGRES_PASSWORD,
            DEBUG="0",
            COOKIE_SECURE="0",
        )
        self.assert_cookie_secure(result, False)

    def test_explicit_cookie_secure_true_overrides_debug_default(self):
        result = self.import_settings(
            SECRET_KEY=self.SECRET_KEY,
            POSTGRES_PASSWORD=self.POSTGRES_PASSWORD,
            DEBUG="1",
            COOKIE_SECURE="1",
        )
        self.assert_cookie_secure(result, True)
