"""The one door: a key or the session goes only to the base its host is bound to, over https or to localhost, never through a
redirect, and no answer, error or repr carries it."""
import json

import pytest

from cubicle_sdk.core.errors import CubicleError
from cubicle_sdk.core.transport import Transport, keyed_refusal

KEY = "-".join(["fixture", "transport", "key"])


def ok(seen):
    def send(method, url, headers, body, timeout, follow):
        seen.append({"url": url, "headers": headers, "follow": follow})
        return 200, [("content-type", "application/json")], b'{"ok":true}'
    return send


def test_a_keyed_call_may_go_only_to_its_own_bases_origin_over_https_or_localhost():
    assert keyed_refusal("https://a.example/deck/api", "https://a.example/deck/api/x") is None
    assert keyed_refusal("https://a.example/deck/api", "https://b.example/deck/api/x") == "key_host"
    assert keyed_refusal("http://a.example", "http://a.example/x") == "not_https"
    assert keyed_refusal("http://127.0.0.1:9", "http://127.0.0.1:9/x") is None


def test_a_path_is_relative_to_its_hosts_base():
    t = Transport({"deck": "https://a.example/deck/api"})
    for p in ("https://b.example/x", "//b.example/x", "/../x", "x", "/a/../../x"):
        with pytest.raises(CubicleError) as e:
            t.url("deck", p)
        assert e.value.reason == "key_host"
    assert t.url("deck", "/x", {"a": 1, "b": None}) == "https://a.example/deck/api/x?a=1"


def test_each_key_to_its_own_doors_refused_elsewhere_and_over_plain_http():
    seen = []
    t = Transport({"deck": "https://a.example/api", "venue": "http://b.example", "coord": "https://c.example"}, {"cubicle": KEY}, send=ok(seen))
    t.send("deck", "/x", auth="bearer")
    assert seen[0]["headers"]["authorization"] == f"Bearer {KEY}" and seen[0]["follow"] is False
    with pytest.raises(CubicleError) as e:
        t.send("venue", "/x", auth="x-api-key")
    assert e.value.reason == "not_https"
    with pytest.raises(CubicleError) as e:
        t.send("coord", "/x", auth="x-api-key")
    assert e.value.reason == "no_key"
    t.send("coord", "/x")
    assert "x-api-key" not in seen[-1]["headers"] and seen[-1]["follow"] is True and len(seen) == 2


def test_the_session_cookie_is_the_decks_only():
    t = Transport({"deck": "https://a.example/api", "venue": "https://b.example"}, {"cubicle": KEY}, send=ok([]))
    with pytest.raises(CubicleError) as e:
        t.send("venue", "/x", auth="session")
    assert e.value.reason == "key_host"


def test_no_repr_or_refusal_carries_the_key():
    def refuse(method, url, headers, body, timeout, follow):
        return 401, [("content-type", "application/json")], b'{"ok":false,"error":"unauthorized"}'
    t = Transport({"deck": "https://a.example/api"}, {"cubicle": KEY, "coord": KEY}, send=refuse)
    assert KEY not in repr(t)
    with pytest.raises(CubicleError) as e:
        t.send("deck", "/x", auth="bearer")
    assert e.value.code == "unauthorized"
    assert KEY not in json.dumps(e.value.to_dict()) and KEY not in str(e.value) and KEY not in repr(e.value)


def test_a_refusal_says_why_and_names_the_argument():
    from cubicle_sdk.core.errors import refusal_of, sdk_refusal
    e = refusal_of(400, {"error": "off_market", "why": "priced within 5% of the mid"}, "trade.place")
    assert (e.code, str(e)) == ("off_market", "priced within 5% of the mid")
    assert sdk_refusal("bad_arguments", {"missing": ["market"]}, "decide").to_dict()["facts"] == {"missing": ["market"]}
