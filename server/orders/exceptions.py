from rest_framework.exceptions import APIException


class OutOfStock(APIException):
    """Raised inside the locked transaction when a product has too little stock."""

    status_code = 409
    default_code = "out_of_stock"

    def __init__(self, product_id, name, available):
        self.detail = {
            "detail": f"Only {available} left of {name}.",
            "product_id": product_id,
            "available": available,
        }


class UnknownProduct(APIException):
    """Raised when a checkout references product ids that no longer exist."""

    status_code = 400
    default_code = "unknown_product"

    def __init__(self, product_ids):
        self.detail = {
            "detail": "One or more products no longer exist.",
            "product_ids": product_ids,
        }


class OrderTotalTooLarge(APIException):
    """Raised when the computed total does not fit the money columns."""

    status_code = 400
    default_code = "order_total_too_large"
    default_detail = "Order total is too large."


class DeliverySettingsMissing(APIException):
    """Raised when checkout runs before any delivery fee has been configured."""

    status_code = 503
    default_code = "delivery_settings_missing"
    default_detail = "Delivery settings are not configured."


class InvalidStatusTransition(APIException):
    """Raised when a seller skips a step or unwinds a finished status."""

    status_code = 400
    default_code = "invalid_status_transition"

    def __init__(self, current, new):
        self.detail = {"detail": f"Cannot change status from {current} to {new}."}
