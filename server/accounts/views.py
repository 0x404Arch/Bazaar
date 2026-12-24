from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers, status
from rest_framework.decorators import (
    api_view,
    authentication_classes,
    permission_classes,
    throttle_classes,
)
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from .authentication import IgnoreAuthentication
from .permissions import SameOrigin
from .serializers import RegisterSerializer, UserSerializer
from .throttles import (
    LoginRateThrottle,
    RefreshRateThrottle,
    RegisterRateThrottle,
)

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


@extend_schema(
    request=RegisterSerializer,
    responses={201: UserSerializer},
    auth=[],
)
@api_view(["POST"])
@authentication_classes([IgnoreAuthentication])
@permission_classes([AllowAny, SameOrigin])
@throttle_classes([RegisterRateThrottle])
def register(request):
    serializer = RegisterSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    user = serializer.save()
    response = Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)
    return _set_auth_cookies(response, user)


@extend_schema(
    request=inline_serializer(
        name="Login",
        fields={
            "username": serializers.CharField(),
            "password": serializers.CharField(write_only=True),
        },
    ),
    responses={200: UserSerializer},
    auth=[],
)
@api_view(["POST"])
@authentication_classes([IgnoreAuthentication])
@permission_classes([AllowAny, SameOrigin])
@throttle_classes([LoginRateThrottle])
def login(request):
    if not isinstance(request.data, dict):
        raise AuthenticationFailed("Invalid username or password.")
    username = request.data.get("username")
    password = request.data.get("password")
    if not isinstance(username, str) or not isinstance(password, str):
        raise AuthenticationFailed("Invalid username or password.")
    user = authenticate(request, username=username, password=password)
    if user is None:
        raise AuthenticationFailed("Invalid username or password.")
    return _set_auth_cookies(Response(UserSerializer(user).data), user)


@extend_schema(
    request=None,
    responses={
        200: inline_serializer(
            name="RefreshResponse",
            fields={"detail": serializers.CharField()},
        )
    },
    auth=[],
)
@api_view(["POST"])
@authentication_classes([IgnoreAuthentication])
@permission_classes([AllowAny, SameOrigin])
@throttle_classes([RefreshRateThrottle])
def refresh(request):
    raw_token = request.COOKIES.get(REFRESH_COOKIE)
    if not raw_token:
        raise AuthenticationFailed("Refresh token missing.")
    try:
        token = RefreshToken(raw_token)
    except TokenError as exc:
        raise AuthenticationFailed("Invalid or expired refresh token.") from exc
    user_id = token.payload.get("user_id")
    try:
        user_is_active = (
            get_user_model().objects.filter(pk=user_id, is_active=True).exists()
        )
    except (TypeError, ValueError):
        user_is_active = False
    if not user_is_active:
        raise AuthenticationFailed("Invalid or expired refresh token.")
    response = Response({"detail": "ok"})
    _set_cookie(
        response,
        ACCESS_COOKIE,
        str(token.access_token),
        settings.SIMPLE_JWT["ACCESS_TOKEN_LIFETIME"],
    )
    return response


@extend_schema(request=None, responses={204: None}, auth=[])
@api_view(["POST"])
@authentication_classes([IgnoreAuthentication])
@permission_classes([AllowAny, SameOrigin])
def logout(request):
    response = Response(status=status.HTTP_204_NO_CONTENT)
    response.delete_cookie(ACCESS_COOKIE, path="/")
    response.delete_cookie(REFRESH_COOKIE, path="/")
    return response


@extend_schema(responses={200: UserSerializer})
@api_view(["GET"])
def me(request):
    return Response(UserSerializer(request.user).data)
