from decimal import Decimal

from django.db import migrations

DELIVERY_FEE = Decimal("40.00")
FREE_DELIVERY_ABOVE = Decimal("500.00")


def seed_delivery_fee_config(apps, schema_editor):
    DeliveryFeeConfig = apps.get_model("orders", "DeliveryFeeConfig")
    DeliveryFeeConfig.objects.create(
        delivery_fee=DELIVERY_FEE, free_delivery_above=FREE_DELIVERY_ABOVE
    )


def unseed_delivery_fee_config(apps, schema_editor):
    DeliveryFeeConfig = apps.get_model("orders", "DeliveryFeeConfig")
    # Only remove the untouched seed row, and only if no order points at it.
    DeliveryFeeConfig.objects.filter(
        delivery_fee=DELIVERY_FEE,
        free_delivery_above=FREE_DELIVERY_ABOVE,
        orders__isnull=True,
    ).delete()


class Migration(migrations.Migration):

    dependencies = [
        ("orders", "0002_deliveryfeeconfig_order_delivery_fee_config"),
    ]

    operations = [
        migrations.RunPython(seed_delivery_fee_config, unseed_delivery_fee_config),
    ]
