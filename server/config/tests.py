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
