from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from django.urls import reverse
from django.utils.html import format_html, format_html_join
from django.utils.translation import gettext_lazy as _

from .models import User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = ("username", "email", "is_seller", "is_staff", "is_active")
    list_display_links = None
    list_filter = ()
    actions = None
    change_list_template = "admin/accounts/user/change_list.html"
    fieldsets = BaseUserAdmin.fieldsets + ((_("Seller"), {"fields": ("is_seller",)}),)

    def get_list_display(self, request):
        @admin.display(description="Actions")
        def user_actions(user):
            links = []
            if self.has_change_permission(request, user):
                links.append(
                    format_html(
                        '<a class="user-action user-action-edit" href="{}" '
                        'title="Edit user" aria-label="Edit user">'
                        '<svg viewBox="0 0 20 20" aria-hidden="true" '
                        'fill="none" stroke="currentColor" stroke-width="1.8" '
                        'stroke-linecap="round" stroke-linejoin="round">'
                        '<path d="M3 14.5 14.5 3a2.1 2.1 0 0 1 3 3L6 17.5 2 18z'
                        'M11.5 6 14 8.5"/>'
                        "</svg></a>",
                        reverse("admin:accounts_user_change", args=(user.pk,)),
                    )
                )
            if self.has_delete_permission(request, user):
                links.append(
                    format_html(
                        '<a class="user-action user-action-delete" href="{}" '
                        'title="Delete user" aria-label="Delete user">'
                        '<svg viewBox="0 0 20 20" aria-hidden="true" '
                        'fill="none" stroke="currentColor" stroke-width="1.8" '
                        'stroke-linecap="round" stroke-linejoin="round">'
                        '<path d="M3 5h14M8 5V3h4v2m3 0-.8 12H5.8L5 5m3 3v6m4-6v6"/>'
                        "</svg></a>",
                        reverse("admin:accounts_user_delete", args=(user.pk,)),
                    )
                )
            return format_html(
                '<span class="user-action-group">{}</span>',
                format_html_join("", "{}", ((link,) for link in links)),
            )

        return (*super().get_list_display(request), user_actions)
