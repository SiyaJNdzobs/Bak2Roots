import math

CREW_TIERS = [(1, 3, 400000), (4, 6, 800000), (7, 10_000, 1500000)]
EXTRA_PAIR_RATE = 0.75
TOURIST_FEE = 0.11
PROVIDER_FEE = 0.09


def nights(days):
    return max(days - 1, 1)


def min_pairs(guests):
    return 1 if guests <= 10 else max(2, math.ceil(guests / 10))


def crew_net(days, pairs):
    first = next(f for lo, hi, f in CREW_TIERS if lo <= days <= hi)
    return first + round(first * EXTRA_PAIR_RATE) * (pairs - 1)


def line_amount(listing, guests, days, qty):
    unit, p = listing["unit"], listing["price_cents"]
    if unit == "PER_DAY":
        return p * days, f"{days} day(s)"
    if unit == "PER_PERSON_NIGHT":
        return p * guests * nights(days), f"{guests} guest(s) x {nights(days)} night(s)"
    if unit == "PER_ROOM_NIGHT":
        rooms = math.ceil(guests / 2)
        return p * rooms * nights(days), f"{rooms} room(s) x {nights(days)} night(s)"
    if unit == "PER_GROUP_DAY":
        return p * qty, f"{qty} day(s) for the group"
    return p * guests * qty, f"{guests} guest(s) x {qty}"


def split_equal(total, n):
    base = total // n
    out = [base] * n
    out[0] += total - base * n
    return out


def quote(listings, items, guests, days, pairs):
    """items: list of {listing_id, qty}; listings: dict id->listing"""
    lines, ops_total = [], 0
    for it in items:
        lst = listings[it["listing_id"]]
        amt, label = line_amount(lst, guests, days, max(int(it.get("qty", 1)), 1))
        ops_total += amt
        lines.append({"listing_id": lst["id"], "name": lst["name"], "operator_id": lst["operator_id"],
                      "operator_name": lst["operator_name"], "category": lst["category"],
                      "qty": max(int(it.get("qty", 1)), 1), "label": label, "amount_cents": amt,
                      "operator_payout_cents": round(amt * (1 - PROVIDER_FEE))})
    pairs = max(pairs, min_pairs(guests))
    net = crew_net(days, pairs)
    crew_listed = round(net / (1 - PROVIDER_FEE))
    base = ops_total + crew_listed
    fee = round(base * TOURIST_FEE)
    total = base + fee
    guide_pool = round(net * 0.6)
    sec_pool = net - guide_pool
    payouts = sum(l["operator_payout_cents"] for l in lines) + net
    return {"lines": lines, "guests": guests, "days": days, "nights": nights(days), "pairs": pairs,
            "operators_total_cents": ops_total, "crew_net_cents": net, "crew_listed_cents": crew_listed,
            "base_cents": base, "tourist_fee_cents": fee, "total_cents": total,
            "guide_shares": split_equal(guide_pool, pairs), "security_shares": split_equal(sec_pool, pairs),
            "commission_cents": total - payouts}


def cancellation(booking, gigs):
    q = booking["quote"]
    op_keep = sum(round(l["operator_payout_cents"] * 0.10) for l in q["lines"])
    crew_keep = 0
    for g in gigs:
        if g.get("holder_id"):
            crew_keep += round(g["share_cents"] * 0.10)
    bak_keep = q["tourist_fee_cents"] + (q["base_cents"] - sum(l["operator_payout_cents"] for l in q["lines"]) - q["crew_net_cents"])
    refund = q["total_cents"] - bak_keep - op_keep - crew_keep
    return {"bak2roots_keeps_cents": bak_keep, "operators_keep_cents": op_keep,
            "crew_keeps_cents": crew_keep, "refund_cents": refund}
