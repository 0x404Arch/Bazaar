import hashlib

from rest_framework.throttling import SimpleRateThrottle


def _username_ident(data):
    username = data.get("username") if isinstance(data, dict) else None
    username = username.strip().lower() if isinstance(username, str) else ""
    # Missing, blank and non-string usernames hash to the same sentinel bucket,
    # so malformed requests stay limited instead of bypassing the throttle.
    return hashlib.sha256(username.encode()).hexdigest()


class UsernameRateThrottle(SimpleRateThrottle):
    """Limit requests per submitted username.

    Keying on the submitted username avoids one shared bucket locking out all
    users and cannot be bypassed by spoofing X-Forwarded-For.
    """

    def get_cache_key(self, request, view):
        return self.cache_format % {
            "scope": self.scope,
            "ident": _username_ident(request.data),
        }


class LoginRateThrottle(UsernameRateThrottle):
    scope = "login"


class RegisterRateThrottle(UsernameRateThrottle):
    scope = "register"


class RefreshRateThrottle(SimpleRateThrottle):
    """Limit refreshes per refresh token (hashed, never the raw token)."""

    scope = "refresh"

    def get_cache_key(self, request, view):
        token = request.COOKIES.get("refresh_token")
        if not token:
            return None
        return self.cache_format % {
            "scope": self.scope,
            "ident": hashlib.sha256(token.encode()).hexdigest(),
        }
