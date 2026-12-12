import { API_URLS } from "../config/api";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

const API = API_URLS.facility;

function activeItems(items = []) {
  return items.filter((item) => item.status === "active");
}

function FacilitySetupPage({ token, onComplete }) {
  const navigate = useNavigate();
  const location = useLocation();
  const previewMode = new URLSearchParams(location.search).get("preview") === "true";
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [facility, setFacility] = useState(null);
  const [step, setStep] = useState(1);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [details, setDetails] = useState({
    name: "",
    address: "",
    city: "",
    region: "",
    country: "",
    description: "",
    contactEmail: "",
    contactPhone: "",
  });

  const [floorName, setFloorName] = useState("");
  const [selectedFloorId, setSelectedFloorId] = useState("");
  const [spaceTypeId, setSpaceTypeId] = useState("");
  const [spaceName, setSpaceName] = useState("");
  const [spaceDescription, setSpaceDescription] = useState("");
  const [bulkSpaceNames, setBulkSpaceNames] = useState("");
  const [customTypeName, setCustomTypeName] = useState("");

  const floors = useMemo(() => activeItems(facility?.floors || []), [facility]);
  const spaceTypes = useMemo(() => activeItems(facility?.spaceTypes || []), [facility]);
  const spaces = useMemo(
    () => floors.flatMap((floor) => activeItems(floor.spaces || []).map((space) => ({
      ...space,
      floorName: floor.name,
    }))),
    [floors],
  );
  const selectedFloor = floors.find((floor) => floor.id === selectedFloorId) || floors[0] || null;

  const request = useCallback(async (path, options = {}) => {
    const method = (options.method || "GET").toUpperCase();
    if (previewMode && method !== "GET") {
      throw new Error("This is a read-only presentation preview. No changes will be saved.");
    }

    const response = await fetch(API + path, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        Authorization: "Bearer " + token,
        ...(options.headers || {}),
      },
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.message || "The facility request could not be completed.");
    }
    return data;
  }, [previewMode, token]);

  const loadSetup = useCallback(async () => {
    setLoading(true);
    setError("");
    setNotice("");

    try {
      const status = await request("/setup/status");
      if (status.setupStatus === "complete" && !previewMode) {
        navigate("/manager/overview", { replace: true });
        return;
      }

      let loadedFacility = null;
      if (status.exists) {
        const result = await request("/");
        loadedFacility = result.facility || null;
      }

      setFacility(loadedFacility);

      if (loadedFacility) {
        setDetails({
          name: loadedFacility.name || "",
          address: loadedFacility.address || "",
          city: loadedFacility.city || "",
          region: loadedFacility.region || "",
          country: loadedFacility.country || "",
          description: loadedFacility.description || "",
          contactEmail: loadedFacility.contactEmail || "",
          contactPhone: loadedFacility.contactPhone || "",
        });

        const loadedFloors = activeItems(loadedFacility.floors || []);
        setSelectedFloorId((current) =>
          loadedFloors.some((floor) => floor.id === current)
            ? current
            : loadedFloors[0]?.id || "",
        );

        if (previewMode) {
          setStep(1);
        } else if (!loadedFloors.length) {
          setStep(2);
        } else {
          const hasSpaces = loadedFloors.some(
            (floor) => activeItems(floor.spaces || []).length > 0,
          );
          setStep(hasSpaces ? 4 : 3);
        }

        const firstType = activeItems(loadedFacility.spaceTypes || [])[0];
        setSpaceTypeId((current) =>
          loadedFacility.spaceTypes?.some((type) => type.id === current && type.status === "active")
            ? current
            : firstType?.id || "",
        );
      } else {
        setStep(1);
      }
    } catch (err) {
      setError(err.message || "Unable to load facility setup.");
    } finally {
      setLoading(false);
    }
  }, [navigate, previewMode, request]);

  useEffect(() => {
    void Promise.resolve().then(loadSetup);
  }, [loadSetup]);

  function updateDetails(event) {
    const { name, value } = event.target;
    setDetails((current) => ({ ...current, [name]: value }));
  }

  async function saveDetails(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");

    try {
      const result = await request("/", {
        method: facility ? "PATCH" : "POST",
        body: JSON.stringify(details),
      });

      setFacility(result.facility);
      setStep(2);
      setNotice(result.message || "Facility information saved.");
    } catch (err) {
      setError(err.message || "Unable to save facility information.");
    } finally {
      setSaving(false);
    }
  }

  async function addFloor(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");

    try {
      const result = await request("/floors", {
        method: "POST",
        body: JSON.stringify({ name: floorName }),
      });

      const newFloor = { ...result.floor, spaces: [] };
      setFacility((current) => ({
        ...current,
        floors: [...(current?.floors || []), newFloor],
        counts: {
          ...(current?.counts || {}),
          floors: (current?.counts?.floors || 0) + 1,
        },
      }));
      setSelectedFloorId(result.floor.id);
      setFloorName("");
      setNotice(result.message || "Floor added.");
    } catch (err) {
      setError(err.message || "Unable to add this floor.");
    } finally {
      setSaving(false);
    }
  }

  async function addCustomType(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");

    try {
      const result = await request("/space-types", {
        method: "POST",
        body: JSON.stringify({ name: customTypeName }),
      });

      setFacility((current) => ({
        ...current,
        spaceTypes: [...(current?.spaceTypes || []), result.spaceType],
      }));
      setSpaceTypeId(result.spaceType.id);
      setCustomTypeName("");
      setNotice(result.message || "Custom space type added.");
    } catch (err) {
      setError(err.message || "Unable to add this space type.");
    } finally {
      setSaving(false);
    }
  }

  function appendCreatedSpaces(createdSpaces) {
    setFacility((current) => {
      if (!current) return current;

      const floorsWithSpaces = current.floors.map((floor) => {
        const additions = createdSpaces.filter((space) => space.floorId === floor.id);
        return additions.length
          ? { ...floor, spaces: [...(floor.spaces || []), ...additions] }
          : floor;
      });

      return {
        ...current,
        floors: floorsWithSpaces,
        counts: {
          ...(current.counts || {}),
          spaces: (current.counts?.spaces || 0) + createdSpaces.length,
        },
      };
    });
  }

  async function submitSpaces(entries, isBulk = false) {
    if (!selectedFloor || !spaceTypeId) {
      setError("Choose a floor and a space type first.");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");

    try {
      const body = isBulk
        ? {
            spaces: entries.map((name) => ({
              name,
              spaceTypeId,
            })),
          }
        : {
            name: entries[0],
            spaceTypeId,
            description: spaceDescription,
          };

      const result = await request("/floors/" + selectedFloor.id + "/spaces", {
        method: "POST",
        body: JSON.stringify(body),
      });

      const createdSpaces = result.spaces || [];
      appendCreatedSpaces(createdSpaces);
      setSpaceName("");
      setSpaceDescription("");
      setBulkSpaceNames("");
      setNotice(result.message || "Spaces added successfully.");
    } catch (err) {
      setError(err.message || "Unable to add the spaces.");
    } finally {
      setSaving(false);
    }
  }

  async function addSingleSpace(event) {
    event.preventDefault();
    if (!spaceName.trim()) {
      setError("Enter a name for the space.");
      return;
    }
    await submitSpaces([spaceName.trim()]);
  }

  async function addBulkSpaces(event) {
    event.preventDefault();
    const names = bulkSpaceNames
      .split(/\r?\n/)
      .map((name) => name.trim())
      .filter(Boolean);

    if (!names.length) {
      setError("Enter at least one space name, one per line.");
      return;
    }
    if (names.length > 100) {
      setError("Add no more than 100 spaces in one batch.");
      return;
    }
    await submitSpaces(names, true);
  }

  function canOpenStep(targetStep) {
    if (targetStep === 1) return true;
    if (targetStep === 2) return Boolean(facility);
    if (targetStep === 3) return floors.length > 0;
    if (targetStep === 4) return spaces.length > 0;
    return false;
  }

  async function completeSetup() {
    setSaving(true);
    setError("");
    setNotice("");

    try {
      const result = await request("/setup/complete", { method: "PATCH" });
      setFacility(result.facility || facility);
      onComplete?.();
      navigate("/manager/overview", { replace: true });
    } catch (err) {
      setError(err.message || "Unable to complete facility setup.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <section className="facility-setup-card">
        <p className="eyebrow">FIRST-TIME SETUP</p>
        <h1>Preparing your facility setup</h1>
        <p className="section-description">Loading your saved progress...</p>
      </section>
    );
  }

  return (
    <div className="facility-setup-page">
      <div className="facility-setup-heading">
        <p className="eyebrow">{previewMode ? "PRESENTATION PREVIEW" : "WELCOME TO FACILITYFIX"}</p>
        <h1>{previewMode ? "Facility setup walkthrough" : "Set up your facility"}</h1>
        <p className="section-description">
          {previewMode
            ? "This read-only preview shows the facility details, floors, spaces and review process. No changes can be made."
            : "Register the building and its first locations. Your progress is saved as you go, so you can return later."}
        </p>
      </div>

      <nav className="facility-setup-stepper" aria-label="Facility setup steps">
        {[
          ["1", "Facility details"],
          ["2", "Floors"],
          ["3", "Spaces"],
          ["4", "Review"],
        ].map(([number, label]) => {
          const target = Number(number);
          const available = canOpenStep(target);
          return (
            <button
              key={number}
              type="button"
              className={"facility-setup-step" + (step === target ? " active" : "") + (step > target ? " complete" : "")}
              disabled={!available || saving}
              onClick={() => setStep(target)}
            >
              <span>{step > target ? "✓" : number}</span>
              <small>{label}</small>
            </button>
          );
        })}
      </nav>

      {error && <p className="error-message" role="alert">{error}</p>}
      {notice && <p className="success-message" role="status">{notice}</p>}

      {step === 1 && (
        <section className="facility-setup-card">
          <div className="facility-setup-card-heading">
            <span className="facility-setup-step-label">STEP 1 OF 4</span>
            <h2>Facility information</h2>
            <p>Enter the official details for the building this FacilityFix workspace will manage.</p>
          </div>

          <form onSubmit={saveDetails} className="facility-setup-form">
            <label htmlFor="facility-name">Official facility name *</label>
            <input id="facility-name" name="name" value={details.name} onChange={updateDetails} maxLength={150} required />

            <label htmlFor="facility-address">Street address *</label>
            <input id="facility-address" name="address" value={details.address} onChange={updateDetails} maxLength={250} required />

            <div className="facility-setup-field-grid">
              <div>
                <label htmlFor="facility-city">City / town *</label>
                <input id="facility-city" name="city" value={details.city} onChange={updateDetails} maxLength={100} required />
              </div>
              <div>
                <label htmlFor="facility-region">Region / state *</label>
                <input id="facility-region" name="region" value={details.region} onChange={updateDetails} maxLength={100} required />
              </div>
              <div>
                <label htmlFor="facility-country">Country *</label>
                <input id="facility-country" name="country" value={details.country} onChange={updateDetails} maxLength={100} required />
              </div>
            </div>

            <label htmlFor="facility-description">Description <span className="facility-optional">(optional)</span></label>
            <textarea id="facility-description" name="description" value={details.description} onChange={updateDetails} maxLength={800} rows={3} />

            <div className="facility-setup-field-grid">
              <div>
                <label htmlFor="facility-contact-email">Official contact email <span className="facility-optional">(optional)</span></label>
                <input id="facility-contact-email" type="email" name="contactEmail" value={details.contactEmail} onChange={updateDetails} maxLength={254} />
              </div>
              <div>
                <label htmlFor="facility-contact-phone">Contact phone <span className="facility-optional">(optional)</span></label>
                <input id="facility-contact-phone" type="tel" name="contactPhone" value={details.contactPhone} onChange={updateDetails} maxLength={40} />
              </div>
            </div>

            <p className="facility-setup-note">Optional details can be completed later. They will not prevent setup.</p>
            <div className="facility-setup-actions">
              <button type="submit" disabled={saving}>{saving ? "Saving..." : "Save and continue"}</button>
            </div>
          </form>
        </section>
      )}

      {step === 2 && (
        <section className="facility-setup-card">
          <div className="facility-setup-card-heading">
            <span className="facility-setup-step-label">STEP 2 OF 4</span>
            <h2>Add building floors</h2>
            <p>Register the floors or levels in this building. You can add more after setup.</p>
          </div>

          <form onSubmit={addFloor} className="facility-setup-inline-form">
            <div>
              <label htmlFor="facility-floor-name">Floor / level name</label>
              <input id="facility-floor-name" value={floorName} onChange={(event) => setFloorName(event.target.value)} placeholder="e.g. Ground Floor" maxLength={100} required />
            </div>
            <button type="submit" disabled={saving}>{saving ? "Adding..." : "Add floor"}</button>
          </form>

          <div className="facility-setup-list">
            {floors.length ? floors.map((floor, index) => (
              <div className="facility-setup-list-row" key={floor.id}>
                <span className="facility-setup-list-index">{index + 1}</span>
                <div>
                  <strong>{floor.name}</strong>
                  <small>{activeItems(floor.spaces || []).length} registered spaces</small>
                </div>
                <span className="facility-setup-state">Saved</span>
              </div>
            )) : <p className="empty-state">No floors added yet.</p>}
          </div>

          <p className="facility-setup-note">You need at least one active floor to continue. Floor ordering and management remain available later.</p>
          <div className="facility-setup-actions facility-setup-actions-between">
            <button type="button" className="secondary-button" onClick={() => setStep(1)}>Back</button>
            <button type="button" disabled={!floors.length} onClick={() => setStep(3)}>Continue to spaces</button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="facility-setup-card">
          <div className="facility-setup-card-heading">
            <span className="facility-setup-step-label">STEP 3 OF 4</span>
            <h2>Register spaces</h2>
            <p>Add the rooms, washrooms, offices and other locations where maintenance issues may occur.</p>
          </div>

          <div className="facility-setup-field-grid">
            <div>
              <label htmlFor="facility-space-floor">Floor</label>
              <select id="facility-space-floor" value={selectedFloor?.id || ""} onChange={(event) => setSelectedFloorId(event.target.value)}>
                {floors.map((floor) => <option key={floor.id} value={floor.id}>{floor.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="facility-space-type">Space type</label>
              <select id="facility-space-type" value={spaceTypeId} onChange={(event) => setSpaceTypeId(event.target.value)}>
                {spaceTypes.map((type) => <option key={type.id} value={type.id}>{type.name}{type.source === "custom" ? " · Custom" : ""}</option>)}
              </select>
            </div>
          </div>

          <section className="facility-setup-subsection">
            <h3>Add a custom space type</h3>
            <p className="section-description">Use this for a category that is not in the built-in list.</p>
            <form className="facility-setup-inline-form" onSubmit={addCustomType}>
              <div>
                <label htmlFor="facility-custom-type">New category name</label>
                <input id="facility-custom-type" value={customTypeName} onChange={(event) => setCustomTypeName(event.target.value)} placeholder="e.g. Generator Room" maxLength={80} required />
              </div>
              <button type="submit" disabled={saving}>{saving ? "Saving..." : "Add category"}</button>
            </form>
          </section>

          <section className="facility-setup-subsection">
            <h3>Add one space</h3>
            <form onSubmit={addSingleSpace}>
              <label htmlFor="facility-space-name">Space name</label>
              <input id="facility-space-name" value={spaceName} onChange={(event) => setSpaceName(event.target.value)} placeholder="e.g. Men's Washroom" maxLength={120} required />
              <label htmlFor="facility-space-description">Description <span className="facility-optional">(optional)</span></label>
              <input id="facility-space-description" value={spaceDescription} onChange={(event) => setSpaceDescription(event.target.value)} placeholder="Additional details" maxLength={500} />
              <button type="submit" disabled={saving || !spaceTypeId || !selectedFloor}>{saving ? "Adding..." : "Add space"}</button>
            </form>
          </section>

          <section className="facility-setup-subsection">
            <h3>Add multiple spaces</h3>
            <p className="section-description">Enter one space name per line. All entries are validated together before anything is saved.</p>
            <form onSubmit={addBulkSpaces}>
              <label htmlFor="facility-bulk-spaces">Space names</label>
              <textarea id="facility-bulk-spaces" rows={5} value={bulkSpaceNames} onChange={(event) => setBulkSpaceNames(event.target.value)} placeholder={"Room 101\nRoom 102\nRoom 103"} />
              <button type="submit" disabled={saving || !spaceTypeId || !selectedFloor}>{saving ? "Adding..." : "Add all spaces"}</button>
            </form>
          </section>

          <div className="facility-setup-current-spaces">
            <h3>Registered spaces ({spaces.length})</h3>
            {spaces.length ? (
              <div className="facility-setup-list">
                {spaces.map((space) => (
                  <div className="facility-setup-list-row" key={space.id}>
                    <span className="facility-setup-list-index">⌖</span>
                    <div>
                      <strong>{space.name}</strong>
                      <small>{space.floorName} · {space.spaceTypeName}</small>
                    </div>
                    <span className="facility-setup-state">Saved</span>
                  </div>
                ))}
              </div>
            ) : <p className="empty-state">Add at least one space to continue.</p>}
          </div>

          <div className="facility-setup-actions facility-setup-actions-between">
            <button type="button" className="secondary-button" onClick={() => setStep(2)}>Back</button>
            <button type="button" disabled={!spaces.length} onClick={() => setStep(4)}>Review setup</button>
          </div>
        </section>
      )}

      {step === 4 && (
        <section className="facility-setup-card">
          <div className="facility-setup-card-heading">
            <span className="facility-setup-step-label">STEP 4 OF 4</span>
            <h2>Review and finish</h2>
            <p>Check the facility details and initial locations before completing setup.</p>
          </div>

          {facility && (
            <div className="facility-setup-review">
              <div className="facility-setup-review-block">
                <span>FACILITY</span>
                <h3>{facility.name}</h3>
                <p>{facility.address}, {facility.city}, {facility.region}, {facility.country}</p>
                {facility.description && <p>{facility.description}</p>}
                {(facility.contactEmail || facility.contactPhone) && (
                  <small>{[facility.contactEmail, facility.contactPhone].filter(Boolean).join(" · ")}</small>
                )}
              </div>

              <div className="facility-setup-review-stats">
                <div><strong>{floors.length}</strong><span>Floors</span></div>
                <div><strong>{spaces.length}</strong><span>Spaces</span></div>
                <div><strong>{spaceTypes.length}</strong><span>Space types</span></div>
              </div>

              <div className="facility-setup-review-block">
                <span>REGISTERED LOCATIONS</span>
                {floors.map((floor) => (
                  <div className="facility-setup-review-floor" key={floor.id}>
                    <strong>{floor.name}</strong>
                    {activeItems(floor.spaces || []).length ? (
                      <ul>
                        {activeItems(floor.spaces || []).map((space) => (
                          <li key={space.id}>{space.name} <small>· {space.spaceTypeName}</small></li>
                        ))}
                      </ul>
                    ) : <p className="facility-setup-note">No spaces on this floor yet.</p>}
                  </div>
                ))}
              </div>
            </div>
          )}

          <p className="facility-setup-note">You can add, rename, reorder or archive floors and spaces later from Facility Information. Completing setup opens the Manager workspace.</p>
          <div className="facility-setup-actions facility-setup-actions-between">
            <button type="button" className="secondary-button" onClick={() => setStep(3)}>Back</button>
            {!previewMode && (
              <button type="button" onClick={completeSetup} disabled={saving || !floors.length || !spaces.length}>
                {saving ? "Completing setup..." : "Complete facility setup"}
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

export default FacilitySetupPage;
