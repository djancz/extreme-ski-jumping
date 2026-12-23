# ADR-0008: Procedural content + CC0 assets

- Status: accepted; extended by ADR-0019 (open elevation data with a source notice)
- Date: 2026-12-07

## Context

Spec §6/§7 forbid unlicensed assets; visual quality must not stall gameplay milestones
behind art production. Licensing provenance of AI-generated assets is unsettled.

## Decision

Hills, terrain, snow, vegetation, stadium elements and weather effects are generated
procedurally from hill definitions and seeded parameters. The jumper is animated
procedurally (pose blending driven by simulation state) — well suited to ski jumping's
iconic postures. Curated third-party assets enter only via CC0/public-domain/MIT sources
(Kenney, Poly Haven, ambientCG candidates), each recorded in `docs/ATTRIBUTIONS.md`
_before_ being committed. AI-generated assets with unclear provenance are rejected.

## Consequences

- Clean licensing, tiny payload, and content that scales with the hill catalog for free.
- Art-direction burden shifts to procedural parameters + lighting/material quality — a
  dedicated polish track in Phase 2/6 (quality tiers in settings).
