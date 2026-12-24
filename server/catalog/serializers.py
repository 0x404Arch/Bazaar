from rest_framework import serializers

from .models import LOW_STOCK_THRESHOLD, Category, Product

MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_STOCK = 2_147_483_647


class CategorySerializer(serializers.ModelSerializer):
    product_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Category
        fields = ("id", "name", "slug", "product_count")


class ProductSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    category_slug = serializers.CharField(source="category.slug", read_only=True)
    seller_username = serializers.CharField(source="seller.username", read_only=True)
    image_url = serializers.SerializerMethodField()
    is_low_stock = serializers.SerializerMethodField()
    image = serializers.ImageField(required=False, allow_null=True, write_only=True)

    class Meta:
        model = Product
        fields = (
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
            "image",
            "image_url",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "is_low_stock",
            "category_name",
            "category_slug",
            "seller",
            "seller_username",
            "image_url",
            "created_at",
            "updated_at",
        )

    def get_image_url(self, obj) -> str | None:
        return obj.image.url if obj.image else None

    def get_is_low_stock(self, obj) -> bool:
        return obj.stock <= LOW_STOCK_THRESHOLD

    def validate_image(self, image):
        if image is None:
            # The column is not nullable, so an explicit null clears the name.
            return ""
        if image.size > MAX_IMAGE_BYTES:
            raise serializers.ValidationError("Image must be 5 MB or smaller.")
        return image

    def validate(self, attrs):
        if self.instance is not None:
            # Stock changes go through the locked stock action, never a generic edit.
            attrs.pop("stock", None)
        return attrs


class StockUpdateSerializer(serializers.Serializer):
    stock = serializers.IntegerField(min_value=0, max_value=MAX_STOCK)
