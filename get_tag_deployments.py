"""
get_tag_deployments.py

Fetches (or loads locally) tagDeployments, tags, and species data from Motus,
joins them together, filters to active deployments, and saves the result as a CSV.

Usage:
    # From URLs (default)
    python get_tag_deployments.py --output ./data

    # From local JSON files
    python get_tag_deployments.py --local ./data --output ./data

    # Custom URLs
    python get_tag_deployments.py \\
        --tag-deployments-url "https://..." \\
        --tags-url "https://..." \\
        --species-url "https://..." \\
        --output ./data
"""

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd
import requests


# ---------------------------------------------------------------------------
# Default URLs
# ---------------------------------------------------------------------------

TAG_DEPLOYMENTS_URL = "https://motus.b-cdn.net/data/dashboard/tagDeployments.json?"
TAGS_URL            = "https://motus.b-cdn.net/data/dashboard/tags.json?"
SPECIES_URL         = "https://motus.b-cdn.net/data/dashboard/species.json?"


# ---------------------------------------------------------------------------
# Data loading
# ---------------------------------------------------------------------------

def load_from_url(url: str) -> list:
    """Fetch JSON from a URL and return the 'results' list."""
    print(f"  Fetching: {url}")
    response = requests.get(url, timeout=30)
    response.raise_for_status()
    return response.json().get("results", [])


def load_from_file(path: Path) -> list:
    """Load JSON from a local file and return the 'results' list."""
    print(f"  Loading: {path}")
    with open(path, "r") as f:
        data = json.load(f)
    # Support both {"results": [...]} and a bare list
    return data.get("results", data) if isinstance(data, dict) else data


def load_data(name: str, url: str, local_dir: Path | None) -> dict:
    """
    Load a dataset as a dict keyed by its ID field.
    Tries local file first if --local is specified, otherwise fetches from URL.

    name: one of 'tagDeployments', 'tags', 'species'
    """
    id_fields = {
        "tagDeployments": "tagDeployID",
        "tags":           "tagID",
        "species":        "speciesID",
    }
    id_field = id_fields[name]

    if local_dir is not None:
        path = local_dir / f"{name}.json"
        if not path.exists():
            sys.exit(f"ERROR: Local file not found: {path}")
        records = load_from_file(path)
    else:
        records = load_from_url(url)

    # Build a dict keyed by the ID field (equivalent to JS Map)
    return {record[id_field]: record for record in records if id_field in record}


# ---------------------------------------------------------------------------
# Core join + filter logic
# ---------------------------------------------------------------------------

def build_tag_deployments(
    tag_deployments: dict,
    tags: dict,
    species: dict,
) -> pd.DataFrame:
    """
    Mirrors the JS getTagDeployments logic:
      1. Filter to deployments with a tsStart and tsEnd > yesterday
      2. Join tag fields (burstInterval, model, projectID, frequency)
      3. Join species fields (english, scientific)
    """
    ts_yesterday = datetime.now(timezone.utc).timestamp() - 24 * 60 * 60

    rows = []
    for d in tag_deployments.values():
        # Filter: must have a start time and still be active as of yesterday
        if d.get("tsStart") is None:
            continue
        ts_end = d.get("tsEnd")
        if ts_end is None or ts_end <= ts_yesterday:
            continue

        # Join tag metadata
        tag = tags.get(d["tagID"]) if isinstance(d.get("tagID"), int) else None
        sp  = species.get(d["speciesID"]) if isinstance(d.get("speciesID"), int) else None

        row = {
            **d,
            "tagBI":      tag.get("burstInterval") if tag else None,
            "model":      tag.get("model")         if tag else None,
            "projectID":  tag.get("projectID")     if tag else None,
            "frequency":  tag.get("frequency")     if tag else None,
            "english":    sp.get("english")        if sp  else None,
            "scientific": sp.get("scientific")     if sp  else None,
        }
        rows.append(row)

    return pd.DataFrame(rows)


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser(
        description="Fetch and join Motus tag deployment data, save as CSV."
    )

    # Source options
    source = parser.add_mutually_exclusive_group()
    source.add_argument(
        "--local",
        type=Path,
        metavar="DIR",
        help="Load from local JSON files in this directory instead of URLs",
    )

    # URL overrides (only relevant when not using --local)
    parser.add_argument("--tag-deployments-url", default=TAG_DEPLOYMENTS_URL)
    parser.add_argument("--tags-url",            default=TAGS_URL)
    parser.add_argument("--species-url",         default=SPECIES_URL)

    # Output
    parser.add_argument(
        "--output",
        type=Path,
        metavar="DIR",
        help="Destination folder for the output CSV",
        default="/opt/sensorgnome/control/public/flexdash/assets/"
    )

    args = parser.parse_args()

    args.output.mkdir(parents=True, exist_ok=True)

    # Load all three datasets
    print("Loading data...")
    tag_deployments = load_data("tagDeployments", args.tag_deployments_url, args.local)
    tags            = load_data("tags",           args.tags_url,            args.local)
    species         = load_data("species",        args.species_url,         args.local)

    print(f"\n  {len(tag_deployments):,} tag deployments")
    print(f"  {len(tags):,} tags")
    print(f"  {len(species):,} species")

    # Build joined + filtered DataFrame
    print("\nJoining and filtering...")
    df = build_tag_deployments(tag_deployments, tags, species)
    print(f"  {len(df):,} active deployments after filtering")

    # Save
    out_path = args.output / "tagDeployments.csv"
    df.to_csv(out_path, index=False)
    print(f"\nSaved to: {out_path}")


if __name__ == "__main__":
    main()