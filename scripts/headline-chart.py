#!/usr/bin/env python3
"""Hand-made Agent Access Index headline chart.

Reads totals from ../data.js (latest public snapshot) and writes
charts/headline.svg, charts/headline-narrow.svg. No site names.
Numbers are computed from the snapshot; nothing is invented.
"""
from __future__ import annotations

import json
import re
from datetime import date
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_JS = ROOT / "data.js"
CHARTS = ROOT / "charts"

INK, MUTED, LINE, SOFT, PAPER = "#111111", "#595959", "#e5e5e5", "#f4f4f5", "#ffffff"
ACCENT = "#4338ca"  # same as the public site --acc
OK = "#c9c9c9"  # not-refused, same as --c-ok
RULE = "#4b4b4b"  # some published rule
FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()


def pct(a: int, b: int) -> int:
    """Match the site's Math.round(100 * a / b) for positive values."""
    return int((100 * a) / b + 0.5)


def load_data() -> dict:
    text = DATA_JS.read_text()
    m = re.search(r"window\.AAI\s*=\s*(\{.*\})\s*;?\s*$", text, re.S)
    if not m:
        raise SystemExit(f"could not parse {DATA_JS}")
    return json.loads(m.group(1))


def fmt_day(d: date, *, year: bool = False) -> str:
    s = f"{MONTHS[d.month - 1]} {d.day}"
    return f"{s}, {d.year}" if year else s


def facts(data: dict) -> dict:
    t = data["totals"]
    n = t["n"]
    no_rules = t["no_rules"]
    refused = t["refused"]
    errors = t["errors"]
    robots = t["robots"]
    some_rule = robots["disallow_agents"] + robots["disallow_training_only"] + robots["named_allowed"]
    not_refused = n - refused - errors
    if some_rule + no_rules != n:
        raise SystemExit(f"rules counts {no_rules}+{some_rule} != n {n}")
    if not_refused < 0:
        raise SystemExit("refused+errors exceed n")
    run = date.fromisoformat(data["run_date"])
    runs = [date.fromisoformat(d) for d in data["run_dates"]]
    first, last = min(runs), max(runs)
    year = last.year
    span = f"{fmt_day(first)} to {fmt_day(last, year=True)}" if first.year == year else (
        f"{fmt_day(first, year=True)} to {fmt_day(last, year=True)}"
    )
    frame = data["frame"]
    title = f"{pct(no_rules, n)}% of top US retailers publish no AI-agent rules"
    source = (
        f"Source: Agent Access Index · {frame} · n={n} · checked on "
        f"{len(runs)} dates, {span} · latest run {fmt_day(run, year=True)}. "
        "Logged-out public pages only. Category aggregates; no site names."
    )
    alt = (
        f"{title} {no_rules} of {n} sites in the {frame} had no published AI-agent rules "
        f"as of the latest check on {fmt_day(run, year=True)}. "
        f"{some_rule} had some published rule "
        f"({robots['named_allowed']} named agents allowed, "
        f"{robots['disallow_training_only']} disallow training crawlers only, "
        f"{robots['disallow_agents']} disallow agents or *). "
        f"{pct(refused, n)}% refused a labeled agent ({refused} of {n}). "
        f"{errors} returned a timeout or network error. "
        f"{not_refused} were not refused: the checked files and homepage loaded normally. "
        f"{source}"
    )
    return {
        "n": n,
        "no_rules": no_rules,
        "some_rule": some_rule,
        "named_allowed": robots["named_allowed"],
        "disallow_training_only": robots["disallow_training_only"],
        "disallow_agents": robots["disallow_agents"],
        "refused": refused,
        "errors": errors,
        "not_refused": not_refused,
        "no_rules_pct": pct(no_rules, n),
        "refused_pct": pct(refused, n),
        "title": title,
        "frame": frame,
        "run": run,
        "span": span,
        "n_dates": len(runs),
        "source": source,
        "alt": alt,
        "sub": f"{no_rules} of {n} sites in the {frame}",
        "as_of": f"Latest check {fmt_day(run, year=True)}",
    }


def tspan_lines(lines, x, y, size, leading, fill, weight="400", anchor="start"):
    out = []
    for i, line in enumerate(lines):
        attr = f'x="{x}" y="{y}"' if i == 0 else f'x="{x}" dy="{leading}"'
        out.append(f'<tspan {attr}>{escape(str(line), quote=False)}</tspan>')
    return (
        f'<text x="{x}" y="{y}" font-family="{FONT}" font-size="{size}" font-weight="{weight}" '
        f'fill="{fill}" text-anchor="{anchor}">{"".join(out)}</text>'
    )


def wrap(text, max_chars):
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if len(t) <= max_chars:
            cur = t
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def svg_doc(width, height, body, id_, title, alt):
    return f'''<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" id="{id_}" width="{width}" height="{height}" viewBox="0 0 {width} {height}" role="img" aria-labelledby="{id_}-title {id_}-desc">
<title id="{id_}-title">{escape(title, quote=False)}</title>
<desc id="{id_}-desc">{escape(alt, quote=False)}</desc>
<defs>
  <pattern id="{id_}-hatch" patternUnits="userSpaceOnUse" width="6" height="6">
    <rect width="6" height="6" fill="#ececec"/>
    <path d="M0 6L6 0" stroke="#bdbdbd" stroke-width="1"/>
  </pattern>
</defs>
{body}
</svg>
'''


def stacked_bar(x, y, w, h, segs, hatch_id):
    """segs: (value, color or 'hatch', total-share denominator)."""
    parts = [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{SOFT}"/>']
    cursor = x
    laid = []
    total = sum(s[0] for s in segs)
    for i, (val, color) in enumerate(segs):
        sw = w * val / total if total else 0
        # last segment absorbs rounding so the bar ends flush
        if i == len(segs) - 1:
            sw = x + w - cursor
        fill = f"url(#{hatch_id})" if color == "hatch" else color
        parts.append(f'<rect x="{cursor:.2f}" y="{y}" width="{sw:.2f}" height="{h}" fill="{fill}"/>')
        laid.append((cursor, sw, val, color))
        cursor += sw
    parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="none" stroke="{LINE}" stroke-width="1"/>')
    return parts, laid


def wide(f: dict) -> tuple[int, float, str]:
    width, margin = 1600, 48
    inner = width - 2 * margin
    parts = []
    y = margin

    # One-sentence title; the percentage is the accent.
    title_size, title_lead = 40, 48
    pct_s = f"{f['no_rules_pct']}%"
    rest = f" of top US retailers publish no AI-agent rules"
    # Draw as two tspans on one line
    parts.append(
        f'<text x="{margin}" y="{y + title_size}" font-family="{FONT}" font-size="{title_size}" '
        f'font-weight="700" fill="{INK}">'
        f'<tspan fill="{ACCENT}">{escape(pct_s, quote=False)}</tspan>'
        f'<tspan>{escape(rest, quote=False)}</tspan></text>'
    )
    y += title_size + 18
    parts.append(tspan_lines([f"{f['sub']}. {f['as_of']}."], margin, y + 18, 18, 24, MUTED, "400"))
    y += 18 + 36

    # Rules bar
    parts.append(tspan_lines(["PUBLISHED AI-AGENT RULES"], margin, y, 13, 16, MUTED, "600"))
    y += 16
    bar_h = 36
    segs = [(f["no_rules"], ACCENT), (f["some_rule"], RULE)]
    bar_parts, laid = stacked_bar(margin, y, inner, bar_h, segs, "headline-hatch")
    parts.extend(bar_parts)
    y += bar_h + 24
    # Labels under segments
    labels = [
        (laid[0][0], f"{f['no_rules']}  no published rules", ACCENT, "start"),
        (laid[1][0] + laid[1][1], f"{f['some_rule']}  some published rule", MUTED, "end"),
    ]
    for x, text, color, anchor in labels:
        parts.append(tspan_lines([text], x, y, 16, 20, color, "600", anchor))
    y += 28
    breakdown = (
        f"Of the {f['some_rule']} with a published rule: "
        f"{f['named_allowed']} named agents allowed · "
        f"{f['disallow_training_only']} disallow training crawlers only · "
        f"{f['disallow_agents']} disallow agents (or *)"
    )
    parts.append(tspan_lines([breakdown], margin, y, 15, 20, MUTED, "400"))
    y += 40

    # Result bar
    parts.append(tspan_lines(["LABELED-AGENT CHECK"], margin, y, 13, 16, MUTED, "600"))
    y += 20
    parts.append(
        f'<text x="{margin}" y="{y + 22}" font-family="{FONT}" font-size="22" font-weight="700" fill="{INK}">'
        f'<tspan fill="{ACCENT}">{f["refused_pct"]}%</tspan>'
        f'<tspan> refused a labeled agent</tspan></text>'
    )
    y += 36
    segs2 = [(f["refused"], ACCENT), (f["errors"], "hatch"), (f["not_refused"], OK)]
    bar_parts, laid2 = stacked_bar(margin, y, inner, bar_h, segs2, "headline-hatch")
    parts.extend(bar_parts)
    y += bar_h + 24
    result_labels = [
        (laid2[0][0], f"{f['refused']}  refused", ACCENT, "start"),
        (laid2[1][0] + laid2[1][1] / 2, f"{f['errors']}  errors", MUTED, "middle"),
        (laid2[2][0] + laid2[2][1], f"{f['not_refused']}  not refused", MUTED, "end"),
    ]
    for x, text, color, anchor in result_labels:
        parts.append(tspan_lines([text], x, y, 16, 20, color, "600", anchor))
    y += 40

    for line_i, line in enumerate(wrap(f["source"], 128)):
        parts.append(tspan_lines([line], margin, y, 14, 18, MUTED, "400"))
        y += 18 if line_i == 0 else 18
    y += margin - 18
    parts.insert(0, f'<rect width="{width}" height="{y}" fill="{PAPER}"/>')
    return width, y, "\n".join(parts)


def swatch(x, y, color, hatch_id):
    fill = f"url(#{hatch_id})" if color == "hatch" else color
    return f'<rect x="{x}" y="{y}" width="10" height="10" fill="{fill}" stroke="{LINE}" stroke-width="1"/>'


def narrow(f: dict) -> tuple[int, float, str]:
    width, margin = 390, 16
    inner = width - 2 * margin
    parts = []
    y = margin

    # Big percentage, then the rest of the sentence wrapped.
    parts.append(tspan_lines([f"{f['no_rules_pct']}%"], margin, y + 52, 52, 52, ACCENT, "700"))
    y += 64
    title_rest = wrap("of top US retailers publish no AI-agent rules", 28)
    parts.append(tspan_lines(title_rest, margin, y + 20, 20, 26, INK, "700"))
    y += 20 + (len(title_rest) - 1) * 26 + 20
    sub_lines = [f"{f['no_rules']} of {f['n']} sites in the", f"{f['frame']}.", f"{f['as_of']}."]
    parts.append(tspan_lines(sub_lines, margin, y + 14, 13, 18, MUTED, "400"))
    y += 14 + (len(sub_lines) - 1) * 18 + 24

    parts.append(tspan_lines(["PUBLISHED AI-AGENT RULES"], margin, y, 11, 14, MUTED, "600"))
    y += 14
    bar_h = 28
    segs = [(f["no_rules"], ACCENT), (f["some_rule"], RULE)]
    bar_parts, _ = stacked_bar(margin, y, inner, bar_h, segs, "headline-narrow-hatch")
    parts.extend(bar_parts)
    y += bar_h + 18
    legend1 = [
        (ACCENT, f"{f['no_rules']}  no published rules"),
        (RULE, f"{f['some_rule']}  some published rule"),
    ]
    for color, label in legend1:
        parts.append(swatch(margin, y - 9, color, "headline-narrow-hatch"))
        parts.append(tspan_lines([label], margin + 16, y, 14, 18, INK, "600"))
        y += 20
    br = wrap(
        f"Of the {f['some_rule']}: {f['named_allowed']} named agents allowed, "
        f"{f['disallow_training_only']} disallow training crawlers only, "
        f"{f['disallow_agents']} disallow agents (or *).",
        42,
    )
    y += 6
    parts.append(tspan_lines(br, margin, y + 13, 12, 16, MUTED, "400"))
    y += 13 + (len(br) - 1) * 16 + 24

    parts.append(tspan_lines(["LABELED-AGENT CHECK"], margin, y, 11, 14, MUTED, "600"))
    y += 20
    parts.append(
        f'<text x="{margin}" y="{y + 18}" font-family="{FONT}" font-size="18" font-weight="700" fill="{INK}">'
        f'<tspan fill="{ACCENT}">{f["refused_pct"]}%</tspan>'
        f'<tspan> refused a labeled agent</tspan></text>'
    )
    y += 28
    segs2 = [(f["refused"], ACCENT), (f["errors"], "hatch"), (f["not_refused"], OK)]
    bar_parts, _ = stacked_bar(margin, y, inner, bar_h, segs2, "headline-narrow-hatch")
    parts.extend(bar_parts)
    y += bar_h + 18
    legend2 = [
        (ACCENT, f"{f['refused']}  refused"),
        ("hatch", f"{f['errors']}  errors"),
        (OK, f"{f['not_refused']}  not refused"),
    ]
    for color, label in legend2:
        parts.append(swatch(margin, y - 9, color, "headline-narrow-hatch"))
        parts.append(tspan_lines([label], margin + 16, y, 14, 18, INK, "600"))
        y += 20
    y += 16
    src_lines = wrap(f["source"], 48)
    parts.append(tspan_lines(src_lines, margin, y, 12, 16, MUTED, "400"))
    y += (len(src_lines) - 1) * 16 + margin + 4
    parts.insert(0, f'<rect width="{width}" height="{y}" fill="{PAPER}"/>')
    return width, y, "\n".join(parts)


def main():
    CHARTS.mkdir(exist_ok=True)
    f = facts(load_data())
    w, h, body = wide(f)
    (CHARTS / "headline.svg").write_text(svg_doc(w, h, body, "headline", f["title"], f["alt"]))
    nw, nh, nbody = narrow(f)
    (CHARTS / "headline-narrow.svg").write_text(
        svg_doc(nw, nh, nbody, "headline-narrow", f["title"], f["alt"])
    )
    # Sidecar for README/HTML wiring (not required at runtime).
    meta = ROOT / "scripts" / "headline-meta.json"
    meta.write_text(json.dumps({
        "title": f["title"],
        "alt": f["alt"],
        "source": f["source"],
        "wide": {"width": w, "height": h},
        "narrow": {"width": nw, "height": nh},
        "numbers": {k: f[k] for k in (
            "n", "no_rules", "some_rule", "named_allowed", "disallow_training_only",
            "disallow_agents", "refused", "errors", "not_refused", "no_rules_pct",
            "refused_pct", "frame", "span", "n_dates",
        )},
        "run_date": f["run"].isoformat(),
        "data_file": "data.js",
    }, indent=2) + "\n")
    print(f"wide {w}x{h:.0f}")
    print(f"narrow {nw}x{nh:.0f}")
    print("TITLE:", f["title"])
    print("ALT:", f["alt"])


if __name__ == "__main__":
    main()
