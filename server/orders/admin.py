from typing import ClassVar

from django import forms
from django.contrib import admin
from django.core.exceptions import PermissionDenied
from django.http import HttpResponseRedirect
from django.urls import reverse
from django.utils import timezone
from django.utils.html import format_html, format_html_join

from .models import DeliveryFeeConfig, Order, OrderItem


class DeliveryFeeConfigForm(forms.ModelForm):
    class Meta:
        model = DeliveryFeeConfig
        fields = ("delivery_fee", "free_delivery_above")
        labels: ClassVar[dict[str, str]] = {
            "delivery_fee": "New delivery fee",
            "free_delivery_above": "Free delivery above (optional)",
        }
        help_texts: ClassVar[dict[str, str]] = {
            "delivery_fee": "Set to 0 for free delivery on every order.",
            "free_delivery_above": (
                "When an order's items total reaches this amount, delivery is free. "
                "Leave blank to disable."
            ),
        }
        widgets: ClassVar[dict[str, forms.Widget]] = {
            "delivery_fee": forms.NumberInput(attrs={"placeholder": "0.00"}),
            "free_delivery_above": forms.NumberInput(
                attrs={"placeholder": "e.g. 500.00"}
            ),
        }


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    can_delete = False
    readonly_fields = (
        "product",
        "product_name",
        "price",
        "quantity",
        "seller",
        "status",
    )

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ("id", "buyer", "status", "total", "created_at")
    list_display_links = None
    list_select_related = ("buyer",)
    inlines = (OrderItemInline,)
    actions = None
    change_list_template = "admin/orders/order/change_list.html"
    # Which settings row priced the order, for auditing a delivery charge.
    readonly_fields = ("delivery_fee_config",)

    def get_list_display(self, request):
        @admin.display(description="Actions")
        def order_actions(order):
            links = []
            if self.has_change_permission(request, order):
                links.append(
                    format_html(
                        '<a class="order-action order-action-edit" href="{}" '
                        'title="Edit order" aria-label="Edit order">'
                        '<svg viewBox="0 0 20 20" aria-hidden="true" '
                        'fill="none" stroke="currentColor" stroke-width="1.8" '
                        'stroke-linecap="round" stroke-linejoin="round">'
                        '<path d="M3 14.5 14.5 3a2.1 2.1 0 0 1 3 3L6 17.5 2 18z'
                        'M11.5 6 14 8.5"/>'
                        "</svg></a>",
                        reverse("admin:orders_order_change", args=(order.pk,)),
                    )
                )
            if self.has_delete_permission(request, order):
                links.append(
                    format_html(
                        '<a class="order-action order-action-delete" href="{}" '
                        'title="Delete order" aria-label="Delete order">'
                        '<svg viewBox="0 0 20 20" aria-hidden="true" '
                        'fill="none" stroke="currentColor" stroke-width="1.8" '
                        'stroke-linecap="round" stroke-linejoin="round">'
                        '<path d="M3 5h14M8 5V3h4v2m3 0-.8 12H5.8L5 5m3 3v6m4-6v6"/>'
                        "</svg></a>",
                        reverse("admin:orders_order_delete", args=(order.pk,)),
                    )
                )
            return format_html(
                '<span class="order-action-group">{}</span>',
                format_html_join("", "{}", ((link,) for link in links)),
            )

        return (*super().get_list_display(request), order_actions)

    def changelist_view(self, request, extra_context=None):
        return super().changelist_view(
            request,
            extra_context={
                **(extra_context or {}),
                "order_status_choices": Order.Status.choices,
            },
        )


@admin.register(DeliveryFeeConfig)
class DeliveryFeeConfigAdmin(admin.ModelAdmin):
    """Settings screen. The change list is the only page: saving adds a row."""

    change_list_template = "admin/orders/deliveryfeeconfig/change_list.html"
    form = DeliveryFeeConfigForm
    actions = None

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def changelist_view(self, request, extra_context=None):
        if not self.has_view_or_change_permission(request):
            raise PermissionDenied

        form = None
        if request.method == "POST":
            if not request.user.has_perm("orders.add_deliveryfeeconfig"):
                raise PermissionDenied
            form = DeliveryFeeConfigForm(request.POST)
            if form.is_valid():
                form.save()
                self.message_user(request, "Delivery settings updated.")
                # Redirect after POST, so a refresh cannot add a second row.
                return HttpResponseRedirect(request.path)
        else:
            form = DeliveryFeeConfigForm()

        current = DeliveryFeeConfig.current()
        context = {
            "form": form,
            "can_update": request.user.has_perm("orders.add_deliveryfeeconfig"),
            "current": current,
            "current_age": _age(current.created_at) if current else None,
            "history": DeliveryFeeConfig.objects.order_by("-created_at", "-id"),
        }
        return super().changelist_view(
            request, extra_context={**(extra_context or {}), **context}
        )


def _age(created_at):
    days = (timezone.now() - created_at).days
    return "today" if days < 1 else f"{days}d ago"
