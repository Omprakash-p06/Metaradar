from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from app.db.session import get_db
from app.models import Development, Asset, Company, Source, Signal
from app.schemas.registry import DevelopmentSummary, SourceRegistryItem

router = APIRouter()


@router.get("/developments", response_model=List[DevelopmentSummary])
async def get_developments_registry(
    disease: Optional[str] = Query(None),
    stage: Optional[str] = Query(None),
    tracked_only: bool = Query(False, description="Return only asset-linked program tracks."),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    """Retrieve indexed clinical/regulatory developments with asset and company details."""
    query = (
        select(
            Development,
            Asset.brand_name.label("asset_name"),
            Company.name.label("company_name"),
            Asset.generic_name.label("generic_name"),
            Asset.modality.label("modality"),
            Asset.mechanism.label("mechanism"),
            Asset.indication.label("indication"),
            Asset.approval_status.label("approval_status"),
            Asset.jurisdiction.label("jurisdiction"),
            func.count(Signal.signal_id).label("signal_count"),
        )
        .outerjoin(Asset, Development.asset_id == Asset.asset_id)
        .outerjoin(Company, Development.company_id == Company.company_id)
        .outerjoin(Signal, Development.development_id == Signal.development_id)
        .group_by(
            Development.development_id,
            Asset.brand_name,
            Company.name,
            Asset.generic_name,
            Asset.modality,
            Asset.mechanism,
            Asset.indication,
            Asset.approval_status,
            Asset.jurisdiction,
        )
    )

    if disease:
        # Escape LIKE wildcards so user input matches literally (a search for
        # "100%" must not match everything); backslash is the escape character.
        escaped_disease = (
            disease.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        )
        query = query.where(Development.disease.ilike(f"%{escaped_disease}%", escape="\\"))
    if stage:
        query = query.where(Development.current_stage == stage)
    if tracked_only:
        query = query.where(Development.asset_id.isnot(None))

    query = query.order_by(Development.updated_at.desc()).offset(offset).limit(limit)
    result = await db.execute(query)
    rows = result.all()

    items = []
    for row in rows:
        dev = row[0]
        items.append(
            DevelopmentSummary(
                development_id=dev.development_id,
                title=dev.title,
                disease=dev.disease,
                current_stage=dev.current_stage,
                asset_name=row[1],
                company_name=row[2],
                generic_name=row[3],
                modality=row[4],
                mechanism=row[5],
                indication=row[6],
                approval_status=row[7],
                jurisdiction=row[8],
                signal_count=row[9] or 0,
                created_at=dev.created_at,
                updated_at=dev.updated_at,
            )
        )
    return items


@router.get("/sources", response_model=List[SourceRegistryItem])
async def get_sources_registry(
    db: AsyncSession = Depends(get_db),
):
    """Retrieve registered data sources with freshness classes and live status."""
    from app.core.config import configuration_error_for

    query = select(Source).order_by(Source.name.asc())
    result = await db.execute(query)
    sources = result.scalars().all()

    CANONICAL_SOURCE_IDS = {
        "pubmed", "clinical_trials", "fda", "ema", "newsapi",
        "fierce_pharma", "biopharmadive", "biopharma_dive", "et_pharma",
    }
    items = []
    seen_ids = set()
    for s in sources:
        if s.source_id not in CANONICAL_SOURCE_IDS:
            continue
        if s.source_id in seen_ids:
            continue
        seen_ids.add(s.source_id)
        if s.source_id == "biopharma_dive":
            seen_ids.add("biopharmadive")
        elif s.source_id == "biopharmadive":
            seen_ids.add("biopharma_dive")
        config_err = configuration_error_for(s.source_id)
        if config_err:
            conn_status = "CONFIGURATION_ERROR"
            err_msg = config_err
        else:
            conn_status = s.connector_status or "NEVER_CONNECTED"
            err_msg = s.configuration_error_message

        items.append(
            SourceRegistryItem(
                source_id=s.source_id,
                name=s.name,
                freshness_class=s.freshness_class,
                tier=s.tier,
                syndication_group=s.syndication_group,
                status=s.status,
                quota_remaining=s.quota_remaining,
                last_success=s.last_success,
                connector_status=conn_status,
                last_attempted=s.last_attempted,
                latency_ms=s.latency_ms,
                records_fetched=s.records_fetched or 0,
                records_accepted=s.records_accepted or 0,
                records_rejected=s.records_rejected or 0,
                http_status=s.http_status,
                configuration_error_message=err_msg,
            )
        )

    canonical_fallbacks = [
        {"source_id": "pubmed", "name": "PubMed MEDLINE (E-Utilities)", "freshness_class": "batch", "syndication_group": "Literature"},
        {"source_id": "clinical_trials", "name": "ClinicalTrials.gov API v2", "freshness_class": "near_real_time", "syndication_group": "Trial Registries"},
        {"source_id": "fda", "name": "openFDA Drugs & Adverse Events", "freshness_class": "delayed", "syndication_group": "Regulatory"},
        {"source_id": "ema", "name": "European Medicines Agency", "freshness_class": "delayed", "syndication_group": "Regulatory"},
        {"source_id": "newsapi", "name": "NewsAPI Industry Feed", "freshness_class": "near_real_time", "syndication_group": "Press / Media", "quota_remaining": 100},
        {"source_id": "fierce_pharma", "name": "Fierce Pharma", "freshness_class": "near_real_time", "syndication_group": "Press / Media", "tier": 3},
        {"source_id": "biopharmadive", "name": "BioPharma Dive", "freshness_class": "near_real_time", "syndication_group": "Press / Media", "tier": 3},
        {"source_id": "et_pharma", "name": "ET Pharma India", "freshness_class": "near_real_time", "syndication_group": "India Pharma Media", "tier": 3},
    ]
    for c in canonical_fallbacks:
        if c["source_id"] not in seen_ids:
            seen_ids.add(c["source_id"])
            if c["source_id"] == "biopharmadive":
                seen_ids.add("biopharma_dive")
            elif c["source_id"] == "biopharma_dive":
                seen_ids.add("biopharmadive")
            config_err = configuration_error_for(c["source_id"])
            conn_status = "CONFIGURATION_ERROR" if config_err else "NEVER_CONNECTED"
            items.append(
                SourceRegistryItem(
                    source_id=c["source_id"],
                    name=c["name"],
                    freshness_class=c["freshness_class"],
                    tier=c.get("tier", 1),
                    syndication_group=c.get("syndication_group", "Public Feed"),
                    status="active",
                    quota_remaining=c.get("quota_remaining"),
                    last_success=None,
                    connector_status=conn_status,
                    last_attempted=None,
                    latency_ms=None,
                    records_fetched=0,
                    records_accepted=0,
                    records_rejected=0,
                    http_status=None,
                    configuration_error_message=config_err,
                )
            )

    return items
