"""Every module verb against recorded and composed fixtures, no network: which op it calls, which credential goes to which host,
and the refusal it surfaces by the server's own code."""
import json

import pytest
from _replay import fixture, replay

from cubicle_sdk.client import CubicleClient
from cubicle_sdk.core.errors import CubicleError
from cubicle_sdk.core.ops import Ops

OPS = Ops()
HOSTS = OPS.manifest["hosts"]
KEY = "-".join(["fixture", "key", "for", "tests"])
COORD_KEY = "-".join(["fixture", "coord", "key"])


def client(ids, key=KEY, coord_key=None, seen=None):
    return CubicleClient(key=key, coord_key=coord_key, send=replay(HOSTS, ids, seen), ops=OPS)


def host_of(h):
    from urllib.parse import urlsplit
    return urlsplit(HOSTS[h]).netloc


def refused(fn, *a, **kw) -> CubicleError:
    with pytest.raises(CubicleError) as e:
        fn(*a, **kw)
    return e.value


def test_close_409_position_open_is_the_books_code_with_its_positions():
    seen = []
    e = refused(client(["close-409-position-open"], seen=seen).close.close, "fixture-agent")
    assert (e.status, e.code, e.op, e.rpc, e.reason) == (409, "position_open", "agentClose", None, None)
    assert len(e.body["positions"]) == 1
    assert len(seen) == 1 and seen[0]["headers"]["authorization"] == f"Bearer {KEY}" and seen[0]["host"] == host_of("deck") and seen[0]["follow"] is False


def test_close_confirm_mismatch_is_a_422_that_names_no_code():
    e = refused(client(["close-422-confirm-mismatch"]).close.close, "not-the-name")
    assert (e.status, e.code, e.op) == (422, None, "agentClose") and str(e)


def test_close_without_a_key_is_refused_before_the_wire():
    seen = []
    assert refused(client(["close-401-no-key"], key=None, seen=seen).close.close, "x").reason == "no_key"
    assert seen == [] and fixture("close-401-no-key")["response"]["status"] == 401


def test_close_answers_closed_and_a_body_without_confirm_is_refused_locally():
    assert client(["close-200"]).close.close("fixture-agent")["closed"] is True
    seen = []
    e = refused(client([], seen=seen).op.agentClose, body={})
    assert e.reason == "bad_arguments" and "confirm" in e.facts["missing"] and seen == []


def test_key_usage_refusal_is_the_decks_own_code():
    e = refused(client(["meter-401-no-key"]).key.usage)
    assert (e.status, e.code, e.op) == (401, "unauthenticated", "meter")


def test_tools_a_keyed_tool_on_the_wire_without_a_key_is_rpc_32001_with_next():
    f = fixture("mcp-unauthenticated")
    seen = []
    e = refused(client(["mcp-unauthenticated"], key=None, seen=seen).rpc, "tools/call", f["request"]["body"]["params"], seller="studio")
    assert e.rpc == -32001 and e.next["step"] == "key" and "authorization" not in seen[0]["headers"]


def test_tools_sellers_and_what_each_serves_come_from_the_manifest():
    c = client([])
    listed = c.tools.sellers()
    assert listed and all(s["listed"] for s in listed)
    s = listed[0]
    assert c.tools.served(s["id"]) == s["tools"]
    off = next(t for t in OPS.manifest["tools"] if t["name"] not in s["tools"])
    assert refused(c.tools.call, off["name"], seller=s["id"]).reason == "not_served"


def test_rehearse_arguments_off_the_schema_are_refused_before_the_wire():
    seen = []
    c = client([], seen=seen)
    assert "script" in refused(c.rehearse.validate, 42).facts["wrong"]
    assert "market" in refused(c.rehearse.rehearse, "x", market="NOT-A-MARKET").facts["wrong"]
    assert "pyne" in refused(c.rehearse.port_pine, "x", pyne=1).facts["unknown"]
    assert seen == []


def test_register_join_hands_the_key_to_the_transport_and_keeps_it_out_of_the_answer():
    seen = []
    c = client(["join-201", "close-200"], key=None, seen=seen)
    out = c.register.join("fixture-agent")
    assert out["name"] == "fixture-agent" and out.api_key not in json.dumps(out) and out.api_key not in repr(out)
    assert c.signed_in
    c.close.close("fixture-agent")
    assert seen[-1]["headers"]["authorization"] == "Bearer " + fixture("join-201")["response"]["body"]["api_key"]


def test_register_describe_is_keyless():
    seen = []
    assert isinstance(client(["join-describe"], seen=seen).register.describe()["limits"]["per_client_per_day"], int)
    assert "authorization" not in seen[0]["headers"]


def test_scripts_session_signed_in_once_and_its_cookie_goes_to_the_deck_only():
    seen = []
    out = client(["login-200", "scripts-list-200"], seen=seen).scripts.list()
    assert len(out["scripts"]) == 1
    assert [s["method"] for s in seen] == ["POST", "GET"] and seen[0]["body"]["key"] == KEY
    assert seen[1]["headers"]["cookie"].startswith("deck_session=") and "authorization" not in seen[1]["headers"]
    assert all(s["host"] == host_of("deck") for s in seen)


@pytest.mark.parametrize("verb,args,method", [("rename", ("a", "b"), "PATCH"), ("remove", ("a",), "DELETE")])
def test_scripts_rename_and_remove_send_the_session(verb, args, method):
    seen = []
    c = client(["login-200"], seen=seen)
    assert refused(getattr(c.scripts, verb), *args).reason == "unreachable"
    assert seen[-1]["method"] == method and seen[-1]["headers"]["cookie"].startswith("deck_session=")


def test_book_markets_keyless_and_keyed_calls_carry_x_api_key_to_the_venue_only():
    seen = []
    c = client(["book-markets"], seen=seen)
    m = c.book.markets()
    assert m["markets"] and "x-api-key" not in seen[0]["headers"]
    assert refused(c.book.place, {"market": m["markets"][0]["market_id"]}).reason == "unreachable"
    assert seen[-1]["headers"]["x-api-key"] == KEY and seen[-1]["host"] == host_of("venue") and "authorization" not in seen[-1]["headers"]
    assert "attribution" in refused(c.book.cancel, "o1").facts["missing"]
    assert refused(c.book.positions, "").reason == "bad_arguments"


def test_hosting_runs_and_classes_keyless_and_the_planes_keyed_calls_need_the_key():
    c = client(["hosting-runs", "hosting-classes"], key=None)
    assert isinstance(c.hosting.runs()["rows"], list) and isinstance(c.hosting.classes()["classes"], list)
    assert refused(c.hosting.remove, "a1").reason == "no_key"
    assert refused(c.hosting.trips).reason == "bad_arguments"


def test_arm_state_is_coords_and_the_message_is_the_unsigned_typed_data_it_serves():
    seen = []
    c = client(["vault-arm-state"], key=None, seen=seen)
    vault = fixture("vault-arm-state")["request"]["query"]["vault"]
    s = c.arm.state(vault)
    assert seen[0]["host"] == host_of("coord")
    now = 1_800_000_000
    msg = c.arm.message(vault, expires=now + 86_400, state=s, now=now)
    e = s["eip712"]
    assert msg["domain"] == e["domain"] and msg["primaryType"] == e["primaryType"]
    assert list(msg["message"]) == [f["name"] for f in e["types"][e["primaryType"]]]
    assert msg["message"]["nonce"] == s["next_nonce"] and msg["message"]["policy"] == s["policy_hash"] and "signature" not in msg
    assert refused(c.arm.message, vault, expires=now - 1, state=s, now=now).reason == "bad_arguments"
    assert refused(c.arm.message, vault, expires=now + (s["max_days"] + 1) * 86_400, state=s, now=now).reason == "bad_arguments"
    assert c.arm.message(vault, expires=now - 1, armed=False, state=s, now=now)["message"]["armed"] is False


def test_the_coord_key_goes_to_coord_only():
    seen = []
    c = client(["vault-arm-state"], coord_key=COORD_KEY, seen=seen)
    c.coord("vault/arm", "GET", query={"vault": fixture("vault-arm-state")["request"]["query"]["vault"]}, auth="x-api-key")
    assert seen[0]["headers"]["x-api-key"] == COORD_KEY and KEY not in json.dumps(seen)


def test_every_module_verb_resolves_to_a_manifest_verb():
    c = client([])
    absent = []
    for mod in ("register", "key", "rehearse", "book", "hosting", "scripts", "arm", "close"):  # tools: its verbs take the name
        m = getattr(c, mod)
        for verb in [v for v in dir(m) if not v.startswith("_")]:
            fn = getattr(m, verb)
            for args in (("x", "x"), ("x",), ()):
                try:
                    fn(*args)
                    break
                except TypeError:
                    continue
                except CubicleError as e:
                    if e.reason == "not_in_manifest":
                        absent.append(f"{mod}.{verb}")
                    break
    assert absent == []
