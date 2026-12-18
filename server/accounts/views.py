from django.conf import settings
from django.contrib.auth import authenticate
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from .serializers import RegisterSerializer, UserSerializer

ACCESS_COOKIE = "access_token"
REFRESH_COOKIE = "refresh_token"


def _set_cookie(response, name, value, lifetime):
    response.set_cookie(
        name,
        value,
        max_age=int(lifetime.total_seconds()),
        httponly=True,
        samesite="Lax",
        secure=settings.COOKIE_SECURE,
        path="/",
    )


def _set_auth_cookies(response, user):
    refresh = RefreshToken.for_user(user)
    _set_cookie(
        response,
        ACCESS_COOKIE,
        str(refresh.access_token),
        settings.SIMPLE_JWT["ACCESS_TOKEN_LIFETIME"],
    )
    _set_cookie(
        response,
        REFRESH_COOKIE,
        str(refresh),
        settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"],
    )
    return response


@api_view(["POST"])
@permission_classes([AllowAny])
def register(request):
    serializer = RegisterSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    user = serializer.save()
    response = Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)
    return _set_auth_cookies(response, user)


@api_view(["POST"])
@permission_classes([AllowAny])
def login(request):
    user = authenticate(
        request,
        username=request.data.get("username"),
        password=request.data.get("password"),
    )
    if user is None:
        raise AuthenticationFailed("Invalid username or password.")
    return _set_auth_cookies(Response(UserSerializer(user).data), user)


@api_view(["POST"])
@permission_classes([AllowAny])
def refresh(request):
    raw_token = request.COOKIES.get(REFRESH_COOKIE)
    if not raw_token:
        raise AuthenticationFailed("Refresh token missing.")
    try:
        token = RefreshToken(raw_token)
    except TokenError as exc:
        raise AuthenticationFailed("Invalid or expired refresh token.") from exc
    response = Response({"detail": "ok"})
    _set_cookie(
        response,
        ACCESS_COOKIE,
        str(token.access_token),
        settings.SIMPLE_JWT["ACCESS_TOKEN_LIFETIME"],
    )
    return response


@api_view(["POST"])
@permission_classes([AllowAny])
def logout(request):
    response = Response(status=status.HTTP_204_NO_CONTENT)
    response.delete_cookie(ACCESS_COOKIE, path="/")
    response.delete_cookie(REFRESH_COOKIE, path="/")
    return response


@api_view(["GET"])
def me(request):
    return Response(UserSerializer(request.user).data)
