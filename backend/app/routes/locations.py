from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.data.west_godavari import (
    DISTRICT_NAME,
    MUNICIPALITIES,
    NAGAR_PANCHAYATS,
    PWBD_CATEGORIES,
    STATE_NAME,
)
from app.database.session import get_db
from app.models import AuthorizedHospital, WestGodavariLocation

router = APIRouter(prefix="/api/locations", tags=["West Godavari Reference Data"])


def _assert_fixed_scope(state: Optional[str], district: Optional[str]) -> None:
    if state and state.strip().lower() != STATE_NAME.lower():
        raise HTTPException(
            status_code=400,
            detail=f"NyayaSetu is scoped exclusively to {STATE_NAME} — {DISTRICT_NAME} District.",
        )
    if district and district.strip().lower() != DISTRICT_NAME.lower():
        raise HTTPException(
            status_code=400,
            detail=f"NyayaSetu is scoped exclusively to {DISTRICT_NAME} District, {STATE_NAME}.",
        )


@router.get("/states")
def get_states(db: Session = Depends(get_db)):
    wg_count = db.query(WestGodavariLocation).count()
    return {
        "fixed_scope": True,
        "states": [
            {
                "code": "AP",
                "name": STATE_NAME,
                "fixed": True,
                "districts_count": 1,
                "mandals_loaded_districts": [DISTRICT_NAME] if wg_count > 0 else [],
            }
        ],
    }


@router.get("/districts")
def get_districts(
    state: Optional[str] = Query(STATE_NAME),
    db: Session = Depends(get_db),
):
    _assert_fixed_scope(state, None)
    wg_count = db.query(WestGodavariLocation).count()
    return {
        "fixed_scope": True,
        "state": STATE_NAME,
        "total_districts": 1,
        "districts": [
            {
                "name": DISTRICT_NAME,
                "state": STATE_NAME,
                "fixed": True,
                "mandals_available": wg_count > 0,
                "mandals_count": wg_count,
            }
        ],
        "source_note": "Fixed geographical scope: Andhra Pradesh — West Godavari District.",
    }


@router.get("/mandals")
def get_mandals(
    state: Optional[str] = Query(STATE_NAME),
    district: Optional[str] = Query(DISTRICT_NAME),
    db: Session = Depends(get_db),
):
    _assert_fixed_scope(state, district)
    rows = (
        db.query(WestGodavariLocation)
        .order_by(WestGodavariLocation.revenue_division, WestGodavariLocation.mandal)
        .all()
    )
    return {
        "state": STATE_NAME,
        "district": DISTRICT_NAME,
        "mandals_available": len(rows) > 0,
        "total_mandals": len(rows),
        "mandals": [
            {
                "id": r.id,
                "mandal": r.mandal,
                "revenue_division": r.revenue_division,
                "urban_body": r.urban_body,
                "pincode": r.pincode,
                "villages_count": len(r.villages or []),
                "villages": r.villages or [],
            }
            for r in rows
        ],
    }


@router.get("/villages")
def get_villages(
    mandal: str = Query(..., min_length=2),
    state: Optional[str] = Query(STATE_NAME),
    district: Optional[str] = Query(DISTRICT_NAME),
    db: Session = Depends(get_db),
):
    _assert_fixed_scope(state, district)
    mandal_clean = mandal.strip()
    row = (
        db.query(WestGodavariLocation)
        .filter(WestGodavariLocation.mandal.ilike(mandal_clean))
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail=f"Mandal '{mandal_clean}' was not found in {DISTRICT_NAME} District.")

    return {
        "state": STATE_NAME,
        "district": DISTRICT_NAME,
        "mandal_id": row.id,
        "mandal": row.mandal,
        "revenue_division": row.revenue_division,
        "urban_body": row.urban_body,
        "pincode": row.pincode,
        "total_villages": len(row.villages or []),
        "villages": row.villages or [],
    }


@router.get("/west-godavari")
def get_west_godavari_locations(db: Session = Depends(get_db)):
    rows = db.query(WestGodavariLocation).order_by(WestGodavariLocation.revenue_division, WestGodavariLocation.mandal).all()
    return {
        "state": STATE_NAME,
        "district": DISTRICT_NAME,
        "municipalities": MUNICIPALITIES,
        "nagar_panchayats": NAGAR_PANCHAYATS,
        "total_mandals": len(rows),
        "mandals": [
            {
                "id": r.id,
                "mandal": r.mandal,
                "revenue_division": r.revenue_division,
                "urban_body": r.urban_body,
                "pincode": r.pincode,
                "villages": r.villages or [],
            }
            for r in rows
        ],
        "source_note": "Official West Godavari District administrative structure (post-2022 AP reorganization).",
    }


@router.get("/hospitals")
def get_authorized_hospitals(
    state: Optional[str] = Query(None),
    district: Optional[str] = Query(None),
    mandal: Optional[str] = Query(None),
    facility_type: Optional[str] = Query(None),
    ownership_type: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    q = db.query(AuthorizedHospital).filter(AuthorizedHospital.is_active.is_(True))
    if state and state != "ALL":
        q = q.filter(AuthorizedHospital.state == state)
    if district and district != "ALL":
        q = q.filter(AuthorizedHospital.district == district)
    if mandal and mandal != "ALL":
        q = q.filter(AuthorizedHospital.mandal == mandal)
    if facility_type and facility_type != "ALL":
        q = q.filter(
            (AuthorizedHospital.facility_category == facility_type)
            | (AuthorizedHospital.facility_type == facility_type)
        )
    if ownership_type and ownership_type != "ALL":
        q = q.filter(AuthorizedHospital.ownership_type == ownership_type)

    rows = q.order_by(AuthorizedHospital.facility_category, AuthorizedHospital.mandal, AuthorizedHospital.name).all()
    if search and search.strip():
        needle = search.strip().lower()
        rows = [
            h for h in rows
            if needle in h.name.lower()
            or needle in h.mandal.lower()
            or needle in (h.location or "").lower()
            or needle in (h.facility_category or "").lower()
            or needle in (h.facility_type or "").lower()
        ]

    # Return full filter facets across active hospitals
    all_active = db.query(AuthorizedHospital).filter(AuthorizedHospital.is_active.is_(True)).all()
    return {
        "state": STATE_NAME,
        "district": DISTRICT_NAME,
        "total_count": len(rows),
        "total_directory_count": len(all_active),
        "confirmed_secondary_count": sum(1 for h in all_active if not h.is_synthetic),
        "prototype_phc_count": sum(1 for h in all_active if h.is_synthetic),
        "filters": {
            "states": sorted({h.state for h in all_active}),
            "districts": sorted({h.district for h in all_active}),
            "mandals": sorted({h.mandal for h in all_active}),
            "facility_categories": ["DH", "AH", "CHC", "PHC", "UPHC"],
            "ownership_types": sorted({h.ownership_type for h in all_active}),
        },
        "hospitals": [
            {
                "id": h.id,
                "code": h.code,
                "name": h.name,
                "facility_type": h.facility_type,
                "facility_category": h.facility_category,
                "state": h.state,
                "district": h.district,
                "mandal": h.mandal,
                "location": h.location or h.mandal,
                "ownership_type": h.ownership_type,
                "address": h.address,
                "authority": h.authority,
                "is_synthetic": h.is_synthetic,
                "is_active": h.is_active,
            }
            for h in rows
        ],
        "verification_note": (
            "Includes 8 confirmed West Godavari secondary-care government facilities (DH/AH/CHC) "
            "plus 37 prototype PHC/UPHC/CHC directory entries mapped across all 20 mandals. "
            "Manual officer verification of certificate authenticity is always required."
        ),
    }


@router.get("/pwbd-categories")
def get_pwbd_categories():
    return {"categories": PWBD_CATEGORIES}
