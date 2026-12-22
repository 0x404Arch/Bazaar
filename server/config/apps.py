from django.contrib.admin.apps import AdminConfig


class BazaarAdminConfig(AdminConfig):
    default_site = "config.admin.BazaarAdminSite"
