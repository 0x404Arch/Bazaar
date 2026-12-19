from django.contrib.auth.models import AnonymousUser
from rest_framework.authentication import BaseAuthentication
from rest_framework_simplejwt.authentication import JWTAuthentication


class CookieJWTAuthentication(JWTAuthentication):
    """Authenticate from the `access_token` cookie. Header auth is not supported."""

    def authenticate(self, request):
        raw_token = request.COOKIES.get("access_token")
        if not raw_token:
            return None
        validated_token = self.get_validated_token(raw_token)
        return self.get_user(validated_token), validated_token


class IgnoreAuthentication(BaseAuthentication):
    """Ignores cookies on auth endpoints while keeping DRF's 401/403 codes."""

    def authenticate(self, request):
        return (AnonymousUser(), None)

    def authenticate_header(self, request):
        return 'Bearer realm="api"'
