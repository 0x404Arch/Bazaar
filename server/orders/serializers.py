from rest_framework import serializers

from .models import Order, OrderItem
from .services import place_order

MAX_QUANTITY = 999
MAX_ITEMS = 50


class OrderItemSerializer(serializers.ModelSerializer):
    image_url = serializers.SerializerMethodField()
    line_total = serializers.SerializerMethodField()

    class Meta:
        model = OrderItem
        fields = (
            "id",
            "product",
            "product_name",
            "image_url",
            "quantity",
            "price",
            "line_total",
        )

    def get_image_url(self, obj):
        return obj.product.image.url if obj.product and obj.product.image else None

    def get_line_total(self, obj):
        # Same string shape as the money fields, so the client parses one format.
        return f"{obj.price * obj.quantity:.2f}"


class OrderSerializer(serializers.ModelSerializer):
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    items = OrderItemSerializer(many=True, read_only=True)

    class Meta:
        model = Order
        fields = (
            "id",
            "status",
            "status_display",
            "subtotal",
            "delivery_fee",
            "total",
            "shipping_name",
            "shipping_phone",
            "shipping_address",
            "created_at",
            "items",
        )


class OrderItemInputSerializer(serializers.Serializer):
    product_id = serializers.IntegerField(min_value=1)
    quantity = serializers.IntegerField(min_value=1, max_value=MAX_QUANTITY)


class OrderCreateSerializer(serializers.Serializer):
    """Checkout input. Prices, totals and status are computed by the server."""

    items = OrderItemInputSerializer(many=True, allow_empty=False)
    shipping_name = serializers.CharField(max_length=100)
    shipping_phone = serializers.CharField(max_length=20)
    shipping_address = serializers.CharField(max_length=500)

    def validate_items(self, items):
        product_ids = [item["product_id"] for item in items]
        if len(product_ids) != len(set(product_ids)):
            raise serializers.ValidationError("Each product may appear only once.")
        if len(items) > MAX_ITEMS:
            raise serializers.ValidationError("Too many items in one order.")
        return items

    def create(self, validated_data):
        items = {
            item["product_id"]: item["quantity"] for item in validated_data.pop("items")
        }
        return place_order(
            buyer=self.context["request"].user, items=items, shipping=validated_data
        )

    def to_representation(self, instance):
        return OrderSerializer(instance).data
