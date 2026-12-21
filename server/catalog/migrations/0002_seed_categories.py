from django.db import migrations

CATEGORIES = [
    ("Fresh Produce", "fresh-produce"),
    ("Groceries", "groceries"),
    ("Fashion", "fashion"),
    ("Home & Living", "home-living"),
    ("Electronics", "electronics"),
    ("Beauty & Care", "beauty-care"),
    ("Sports", "sports"),
]


def seed_categories(apps, schema_editor):
    Category = apps.get_model("catalog", "Category")
    for name, slug in CATEGORIES:
        Category.objects.get_or_create(slug=slug, defaults={"name": name})


def unseed_categories(apps, schema_editor):
    Category = apps.get_model("catalog", "Category")
    # Product.category is PROTECT, so only remove seeded categories nothing uses.
    Category.objects.filter(
        slug__in=[slug for _, slug in CATEGORIES], products__isnull=True
    ).delete()


class Migration(migrations.Migration):

    dependencies = [
        ("catalog", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(seed_categories, unseed_categories),
    ]
