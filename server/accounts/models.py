from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    """Base user. A seller is any user the admin has flagged with `is_seller`."""

    is_seller = models.BooleanField(default=False)
