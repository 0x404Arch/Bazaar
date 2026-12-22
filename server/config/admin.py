from datetime import datetime, time, timedelta
from decimal import Decimal

from django.contrib.admin import AdminSite
from django.contrib.auth import get_user_model
from django.db.models import Count, DecimalField, F, Sum
from django.db.models.functions import TruncDate
from django.utils import timezone

from catalog.models import LOW_STOCK_THRESHOLD, Product
from orders.models import Order, OrderItem


class BazaarAdminSite(AdminSite):
    index_template = "admin/index.html"

    def index(self, request, extra_context=None):
        context = {}
        if request.user.is_superuser:
            context["dashboard"] = get_dashboard_data(request)
        return super().index(request, {**context, **(extra_context or {})})


def get_dashboard_data(request):
    today = timezone.localdate()
    local_timezone = timezone.get_current_timezone()
    period = request.GET.get("period", "7d")
    if period not in {"today", "yesterday", "7d", "all"}:
        period = "7d"

    start_date = None
    end_date = None
    if period == "today":
        start_date = today
        end_date = today + timedelta(days=1)
    elif period == "yesterday":
        start_date = today - timedelta(days=1)
        end_date = today
    elif period == "7d":
        start_date = today - timedelta(days=6)
        end_date = today + timedelta(days=1)

    orders = Order.objects.all()
    if start_date:
        start = timezone.make_aware(
            datetime.combine(start_date, time.min), local_timezone
        )
        orders = orders.filter(created_at__gte=start)
    if end_date:
        end = timezone.make_aware(datetime.combine(end_date, time.min), local_timezone)
        orders = orders.filter(created_at__lt=end)

    delivered_orders = orders.filter(status=Order.Status.DELIVERED)
    revenue = delivered_orders.aggregate(total=Sum("total"))["total"] or Decimal("0.00")
    user_model = get_user_model()
    status_counts = dict(
        orders.values("status")
        .annotate(total=Count("id"))
        .values_list("status", "total")
    )
    status_colors = {
        Order.Status.DELIVERED: "#38805a",
        Order.Status.CANCELLED: "#c2412d",
        Order.Status.PENDING: "#d99a24",
        Order.Status.CONFIRMED: "#ea580c",
        Order.Status.SHIPPED: "#64748b",
    }
    status_total = sum(status_counts.values())
    status_slices = []
    current_percent = 0.0
    for status, label in Order.Status.choices:
        count = status_counts.get(status, 0)
        next_percent = (
            current_percent + count / status_total * 100 if status_total else 0
        )
        status_slices.append(
            {
                "label": label,
                "count": count,
                "color": status_colors[status],
                "start": round(current_percent, 2),
                "end": round(next_percent, 2),
            }
        )
        current_percent = next_percent

    chart_start = today - timedelta(days=13)
    chart_start_at = timezone.make_aware(
        datetime.combine(chart_start, time.min), local_timezone
    )
    chart_orders = Order.objects.filter(created_at__gte=chart_start_at)
    daily_orders = {
        row["day"]: row["count"]
        for row in chart_orders.annotate(
            day=TruncDate("created_at", tzinfo=local_timezone)
        )
        .values("day")
        .annotate(count=Count("id"))
    }
    daily_revenue = {
        row["day"]: row["revenue"]
        for row in chart_orders.filter(status=Order.Status.DELIVERED)
        .annotate(day=TruncDate("created_at", tzinfo=local_timezone))
        .values("day")
        .annotate(revenue=Sum("total"))
    }
    chart_points = [
        {
            "label": (chart_start + timedelta(days=offset)).strftime("%d %b"),
            "orders": daily_orders.get(chart_start + timedelta(days=offset), 0),
            "revenue": daily_revenue.get(
                chart_start + timedelta(days=offset), Decimal("0.00")
            ),
        }
        for offset in range(14)
    ]
    max_orders = max((point["orders"] for point in chart_points), default=0)
    max_revenue = max((point["revenue"] for point in chart_points), default=0)
    for point in chart_points:
        point["orders_height"] = (
            round(point["orders"] / max_orders * 100) if max_orders else 0
        )
        point["revenue_height"] = (
            round(point["revenue"] / max_revenue * 100) if max_revenue else 0
        )

    low_stock_products = (
        Product.objects.filter(stock__lte=LOW_STOCK_THRESHOLD)
        .select_related("seller")
        .order_by("stock", "name")
    )
    top_sellers = (
        OrderItem.objects.filter(
            order__status=Order.Status.DELIVERED,
            seller__isnull=False,
            order__in=delivered_orders,
        )
        .values("seller__username")
        .annotate(
            revenue=Sum(
                F("price") * F("quantity"),
                output_field=DecimalField(max_digits=14, decimal_places=2),
            ),
            item_count=Count("id"),
        )
        .order_by("-revenue")[:5]
    )
    max_seller_revenue = max(
        (seller["revenue"] for seller in top_sellers), default=Decimal("0.00")
    )
    for seller in top_sellers:
        seller["revenue_width"] = (
            round(seller["revenue"] / max_seller_revenue * 100)
            if max_seller_revenue
            else 0
        )

    return {
        "period": period,
        "period_label": {
            "today": "Today",
            "yesterday": "Yesterday",
            "7d": "Last 7 days",
            "all": "All time",
        }[period],
        "order_count": orders.count(),
        "revenue": revenue,
        "delivered_count": delivered_orders.count(),
        "customer_count": user_model.objects.filter(
            is_active=True, is_staff=False
        ).count(),
        "seller_count": user_model.objects.filter(
            is_active=True, is_seller=True
        ).count(),
        "product_count": Product.objects.count(),
        "low_stock_count": low_stock_products.count(),
        "low_stock_products": low_stock_products[:6],
        "status_slices": status_slices,
        "status_total": status_total,
        "status_background": (
            "conic-gradient("
            + ", ".join(
                f"{slice['color']} {slice['start']}% {slice['end']}%"
                for slice in status_slices
                if slice["count"]
            )
            + ")"
            if status_total
            else "#e7e5e4"
        ),
        "chart_points": chart_points,
        "top_sellers": top_sellers,
        "recent_orders": Order.objects.select_related("buyer").order_by(
            "-created_at", "-id"
        )[:8],
    }
