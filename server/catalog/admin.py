from django.contrib import admin
from django.contrib.auth import get_user_model
from django.http import HttpResponseRedirect
from django.urls import reverse
from django.utils.html import format_html, format_html_join

from .models import Category, Product


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ("name", "slug")
    list_display_links = None
    actions = None
    change_list_template = "admin/catalog/category/change_list.html"

    def get_list_display(self, request):
        @admin.display(description="Actions")
        def category_actions(category):
            links = []
            if self.has_change_permission(request, category):
                links.append(
                    format_html(
                        '<a class="category-action category-action-edit" href="{}" '
                        'title="Edit category" aria-label="Edit category">'
                        '<svg viewBox="0 0 20 20" aria-hidden="true" '
                        'fill="none" stroke="currentColor" stroke-width="1.8" '
                        'stroke-linecap="round" stroke-linejoin="round">'
                        '<path d="M3 14.5 14.5 3a2.1 2.1 0 0 1 3 3L6 17.5 2 18z'
                        'M11.5 6 14 8.5"/>'
                        "</svg></a>",
                        reverse("admin:catalog_category_change", args=(category.pk,)),
                    )
                )
            if self.has_delete_permission(request, category):
                links.append(
                    format_html(
                        '<a class="category-action category-action-delete" href="{}" '
                        'title="Delete category" aria-label="Delete category">'
                        '<svg viewBox="0 0 20 20" aria-hidden="true" '
                        'fill="none" stroke="currentColor" stroke-width="1.8" '
                        'stroke-linecap="round" stroke-linejoin="round">'
                        '<path d="M3 5h14M8 5V3h4v2m3 0-.8 12H5.8L5 5m3 3v6m4-6v6"/>'
                        "</svg></a>",
                        reverse("admin:catalog_category_delete", args=(category.pk,)),
                    )
                )
            return format_html(
                '<span class="category-action-group">{}</span>',
                format_html_join("", "{}", ((link,) for link in links)),
            )

        return (*super().get_list_display(request), category_actions)


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ("name", "seller", "category", "price", "stock")
    list_display_links = None
    list_select_related = ("seller", "category")
    actions = None
    change_list_template = "admin/catalog/product/change_list.html"

    def get_list_display(self, request):
        @admin.display(description="Actions")
        def product_actions(product):
            links = []
            if self.has_change_permission(request, product):
                links.append(
                    format_html(
                        '<a class="product-action product-action-edit" href="{}" '
                        'title="Edit product" aria-label="Edit product">'
                        '<svg viewBox="0 0 20 20" aria-hidden="true" '
                        'fill="none" stroke="currentColor" stroke-width="1.8" '
                        'stroke-linecap="round" stroke-linejoin="round">'
                        '<path d="M3 14.5 14.5 3a2.1 2.1 0 0 1 3 3L6 17.5 2 18z'
                        'M11.5 6 14 8.5"/>'
                        "</svg></a>",
                        reverse("admin:catalog_product_change", args=(product.pk,)),
                    )
                )
            if self.has_delete_permission(request, product):
                links.append(
                    format_html(
                        '<a class="product-action product-action-delete" href="{}" '
                        'title="Delete product" aria-label="Delete product">'
                        '<svg viewBox="0 0 20 20" aria-hidden="true" '
                        'fill="none" stroke="currentColor" stroke-width="1.8" '
                        'stroke-linecap="round" stroke-linejoin="round">'
                        '<path d="M3 5h14M8 5V3h4v2m3 0-.8 12H5.8L5 5m3 3v6m4-6v6"/>'
                        "</svg></a>",
                        reverse("admin:catalog_product_delete", args=(product.pk,)),
                    )
                )
            return format_html(
                '<span class="product-action-group">{}</span>',
                format_html_join("", "{}", ((link,) for link in links)),
            )

        return (*super().get_list_display(request), product_actions)

    def changelist_view(self, request, extra_context=None):
        if request.method == "GET":
            params = request.GET.copy()
            removed = False
            for key in ("seller__id__exact", "category__id__exact"):
                if params.get(key) == "":
                    del params[key]
                    removed = True
            if removed:
                query = params.urlencode()
                url = f"{request.path}?{query}" if query else request.path
                return HttpResponseRedirect(url)
        return super().changelist_view(
            request,
            extra_context={
                **(extra_context or {}),
                "seller_choices": get_user_model()
                .objects.filter(is_seller=True)
                .order_by("username")
                .values_list("pk", "username"),
                "category_choices": Category.objects.values_list("pk", "name"),
            },
        )
