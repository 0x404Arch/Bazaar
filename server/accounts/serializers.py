from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from rest_framework import serializers

from .models import VendorStaff
from .permissions import STAFF_PERMISSIONS, vendor_staff_permissions

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    staff_permissions = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "email",
            "is_seller",
            "is_staff",
            "staff_permissions",
        )
        read_only_fields = fields

    def get_staff_permissions(self, obj) -> list[str]:
        return vendor_staff_permissions(obj)


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True)

    class Meta:
        model = User
        fields = ("username", "email", "password")

    def validate(self, attrs):
        user = User(username=attrs.get("username", ""), email=attrs.get("email", ""))
        try:
            validate_password(attrs["password"], user=user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"password": exc.messages})
        return attrs

    def create(self, validated_data):
        return User.objects.create_user(**validated_data)


class VendorStaffSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True)

    class Meta:
        model = VendorStaff
        fields = ("id", "username", "permissions", "created_at")
        read_only_fields = fields


def validate_staff_permissions(value):
    if not isinstance(value, list) or not value:
        raise serializers.ValidationError("Choose at least one permission.")
    if any(permission not in STAFF_PERMISSIONS for permission in value):
        raise serializers.ValidationError("Unknown permission.")
    return [permission for permission in STAFF_PERMISSIONS if permission in value]


class VendorStaffCreateSerializer(serializers.Serializer):
    username = serializers.CharField(trim_whitespace=True)
    permissions = serializers.JSONField()

    def validate_username(self, value):
        user = User.objects.filter(username=value, is_active=True).first()
        if user is None:
            raise serializers.ValidationError("No active account with this username.")
        seller = self.context["request"].user
        if user.id == seller.id:
            raise serializers.ValidationError("You cannot add yourself as staff.")
        if user.is_seller:
            raise serializers.ValidationError(
                "Seller accounts cannot be added as staff."
            )
        if user.is_staff:
            raise serializers.ValidationError(
                "Admin accounts cannot be added as staff."
            )
        if VendorStaff.objects.filter(user=user).exists():
            raise serializers.ValidationError("This account is already staff.")
        self.target_user = user
        return value

    def validate_permissions(self, value):
        return validate_staff_permissions(value)

    def create(self, validated_data):
        try:
            with transaction.atomic():
                return VendorStaff.objects.create(
                    seller=self.context["request"].user,
                    user=self.target_user,
                    permissions=validated_data["permissions"],
                )
        except IntegrityError as exc:
            raise serializers.ValidationError(
                {"username": ["This account is already staff."]}
            ) from exc


class VendorStaffUpdateSerializer(serializers.ModelSerializer):
    permissions = serializers.JSONField()

    class Meta:
        model = VendorStaff
        fields = ("permissions",)

    def validate_permissions(self, value):
        return validate_staff_permissions(value)
