from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from django.utils.translation import gettext_lazy as _

from .models import User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = ("username", "email", "is_seller", "is_staff", "is_active")
    list_filter = BaseUserAdmin.list_filter + ("is_seller",)
    fieldsets = BaseUserAdmin.fieldsets + ((_("Seller"), {"fields": ("is_seller",)}),)
