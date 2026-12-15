import LoadingSpinner from "../components/LoadingSpinner";
import FacilitySelect from "../components/FacilitySelect";
import ManagementListControls from "../components/ManagementListControls";
import { API_URLS } from "../config/api";
import ConfirmationModal from "../components/ConfirmationModal";
import { useCallback, useEffect, useMemo, useState } from "react";

const API = API_URLS.facility;

function active(items = []) {
  return items.filter((item) => item.status === "active");
}

const AUDIT_ACTION_LABELS = {
  facility_created: "Facility registered",
  facility_updated: "Facility details updated",
  floor_added: "Floor added",
  floors_reordered: "Floor order changed",
  floor_renamed: "Floor renamed",
  floor_archived: "Floor archived",
  space_type_added: "Custom space type added",
  space_type_renamed: "Space type renamed",
  space_type_archived: "Space type archived",
  spaces_added: "Spaces added",
  space_updated: "Space updated or moved",
  space_archived: "Space archived",
  setup_completed: "Facility setup completed",
  reporter_authorized: "Reporter authorization created",
  reporter_authorization_updated: "Reporter authorization updated",
  reporter_access_reactivated: "Reporter access reactivated",
  reporter_access_revoked: "Reporter access revoked",
  repairer_authorized: "Repairer authorization created",
  repairer_authorization_updated: "Repairer authorization updated",
  repairer_access_reactivated: "Repairer access reactivated",
  repairer_access_revoked: "Repairer access revoked",
  reporter_access_approved: "Reporter access request approved",
  reporter_access_rejected: "Reporter access request rejected",
  profile_photo_approved: "Profile photo request approved",
  profile_photo_rejected: "Profile photo request rejected",
  repairer_email_change_approved: "Repairer email change approved for verification",
  repairer_email_change_rejected: "Repairer email change rejected",
  repairer_email_verification_delivery_failed: "Repairer email verification delivery failed",
};

function auditValue(value) {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) {
    return value.map((item) => (
      item && typeof item === "object" ? (item.name || item.id || "Item") : String(item)
    )).join(", ");
  }
  if (typeof value === "object") {
    if (typeof value.count === "number") {
      const names = Array.isArray(value.names) ? value.names.join(", ") : "";
      return names
        ? `${value.count} item(s): ${names}${value.truncated ? ", and more" : ""}`
        : `${value.count} item(s)`;
    }
    if (value.name) return `${value.name}${value.status ? " (" + value.status + ")" : ""}`;
    if (value.status) return value.status;
    return JSON.stringify(value);
  }
  return String(value);
}

function FacilityInformationPage({ token, user }) {
  const isManager = user?.role === "manager";
  const [facility, setFacility] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmAction, setConfirmAction] = useState(null);
  const [auditEvents, setAuditEvents] = useState([]);
  const [auditCursor, setAuditCursor] = useState(null);
  const [auditHasMore, setAuditHasMore] = useState(false);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState("");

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

  const [newFloorName, setNewFloorName] = useState("");
  const [editingFloorId, setEditingFloorId] = useState("");
  const [editingFloorName, setEditingFloorName] = useState("");
  const [floorSearch, setFloorSearch] = useState("");
  const [floorStatusFilter, setFloorStatusFilter] = useState("all");

  const [newTypeName, setNewTypeName] = useState("");
  const [editingTypeId, setEditingTypeId] = useState("");
  const [editingTypeName, setEditingTypeName] = useState("");
  const [spaceTypeSearch, setSpaceTypeSearch] = useState("");
  const [spaceTypeStatusFilter, setSpaceTypeStatusFilter] = useState("all");
  const [spaceTypeSourceFilter, setSpaceTypeSourceFilter] = useState("all");

  const [selectedFloorId, setSelectedFloorId] = useState("");
  const [selectedSpaceTypeId, setSelectedSpaceTypeId] = useState("");
  const [newSpaceName, setNewSpaceName] = useState("");
  const [newSpaceDescription, setNewSpaceDescription] = useState("");
  const [bulkNames, setBulkNames] = useState("");
  const [editingSpace, setEditingSpace] = useState(null);
  const [spaceSearch, setSpaceSearch] = useState("");
  const [spaceFloorFilter, setSpaceFloorFilter] = useState("all");
  const [spaceCategoryFilter, setSpaceCategoryFilter] = useState("all");
  const [spaceStatusFilter, setSpaceStatusFilter] = useState("all");

  const floors = useMemo(
    () => (facility?.floors || []).slice().sort(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name),
    ),
    [facility],
  );
  const activeFloors = useMemo(() => active(floors), [floors]);
  const spaceTypes = useMemo(() => facility?.spaceTypes || [], [facility]);
  const activeSpaceTypes = useMemo(() => active(spaceTypes), [spaceTypes]);
  const spaces = useMemo(
    () => floors.flatMap((floor) => (floor.spaces || []).map((space) => ({
      ...space,
      floorName: floor.name,
    }))),
    [floors],
  );
  const activeSpaces = useMemo(() => active(spaces), [spaces]);

  const normalizedFloorSearch = floorSearch.trim().toLocaleLowerCase();
  const filteredFloors = floors.filter((floor) => {
    if (floorStatusFilter !== "all" && floor.status !== floorStatusFilter) return false;
    return !normalizedFloorSearch || String(floor.name || "").toLocaleLowerCase().includes(normalizedFloorSearch);
  });

  const normalizedSpaceTypeSearch = spaceTypeSearch.trim().toLocaleLowerCase();
  const filteredSpaceTypes = spaceTypes.filter((type) => {
    if (spaceTypeStatusFilter !== "all" && type.status !== spaceTypeStatusFilter) return false;
    if (spaceTypeSourceFilter !== "all" && type.source !== spaceTypeSourceFilter) return false;
    return !normalizedSpaceTypeSearch || String(type.name || "").toLocaleLowerCase().includes(normalizedSpaceTypeSearch);
  });

  const normalizedSpaceSearch = spaceSearch.trim().toLocaleLowerCase();
  const spaceFiltersActive = Boolean(
    normalizedSpaceSearch ||
    spaceFloorFilter !== "all" ||
    spaceCategoryFilter !== "all" ||
    spaceStatusFilter !== "all"
  );
  const filteredSpaceGroups = floors.map((floor) => ({
    ...floor,
    visibleSpaces: (floor.spaces || []).filter((space) => {
      if (spaceFloorFilter !== "all" && floor.id !== spaceFloorFilter) return false;
      if (spaceCategoryFilter !== "all" && space.spaceTypeId !== spaceCategoryFilter) return false;
      if (spaceStatusFilter !== "all" && space.status !== spaceStatusFilter) return false;
      if (!normalizedSpaceSearch) return true;
      return [
        space.name,
        space.description,
        space.spaceTypeName,
        floor.name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase()
        .includes(normalizedSpaceSearch);
    }),
  })).filter((floor) => !spaceFiltersActive || floor.visibleSpaces.length > 0);
  const filteredSpacesCount = filteredSpaceGroups.reduce(
    (total, floor) => total + floor.visibleSpaces.length,
    0,
  );

  const request = useCallback(async (pathSuffix, options = {}) => {
    const response = await fetch(API + pathSuffix, {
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
  }, [token]);

  const loadAudit = useCallback(async ({ cursor = null, append = false } = {}) => {
    if (!isManager) return;

    setAuditLoading(true);
    setAuditError("");

    try {
      const params = new URLSearchParams({ limit: "15" });
      if (cursor) params.set("cursor", cursor);
      const result = await request("/audit?" + params.toString());

      setAuditEvents((current) => append
        ? [...current, ...(result.events || [])]
        : (result.events || []));
      setAuditCursor(result.nextCursor || null);
      setAuditHasMore(Boolean(result.hasMore));
    } catch (err) {
      setAuditError(err.message || "Unable to load facility audit history.");
    } finally {
      setAuditLoading(false);
    }
  }, [isManager, request]);

  const loadFacility = useCallback(async (showLoader = true) => {
    if (showLoader) setLoading(true);
    setError("");

    try {
      const query = isManager ? "?includeArchived=true" : "";
      const result = await request("/" + query);
      const loaded = result.facility;
      setFacility(loaded);
      setDetails({
        name: loaded.name || "",
        address: loaded.address || "",
        city: loaded.city || "",
        region: loaded.region || "",
        country: loaded.country || "",
        description: loaded.description || "",
        contactEmail: loaded.contactEmail || "",
        contactPhone: loaded.contactPhone || "",
      });

      const availableFloors = active(loaded.floors || []);
      setSelectedFloorId((current) =>
        availableFloors.some((floor) => floor.id === current)
          ? current
          : availableFloors[0]?.id || "",
      );

      const availableTypes = active(loaded.spaceTypes || []);
      setSelectedSpaceTypeId((current) =>
        availableTypes.some((type) => type.id === current)
          ? current
          : availableTypes[0]?.id || "",
      );
    } catch (err) {
      setError(err.message || "Unable to load Facility Information.");
    } finally {
      if (showLoader) setLoading(false);
    }
  }, [isManager, request]);

  useEffect(() => {
    void Promise.resolve().then(() => {
      loadFacility();
      if (isManager) loadAudit();
    });
  }, [isManager, loadAudit, loadFacility]);

  function showNotice(message) {
    setNotice(message);
    setError("");
  }

  async function runAction(action, successMessage) {
    setSaving(true);
    setError("");
    setNotice("");

    try {
      const result = await action();
      await loadFacility(false);
      if (isManager) await loadAudit();
      showNotice(result?.message || successMessage);
      return true;
    } catch (err) {
      setError(err.message || "The change could not be saved.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  function updateDetails(event) {
    const { name, value } = event.target;
    setDetails((current) => ({ ...current, [name]: value }));
  }

  async function saveDetails(event) {
    event.preventDefault();
    await runAction(
      () => request("/", {
        method: "PATCH",
        body: JSON.stringify(details),
      }),
      "Facility information updated successfully.",
    );
  }

  async function addFloor(event) {
    event.preventDefault();
    const succeeded = await runAction(
      () => request("/floors", {
        method: "POST",
        body: JSON.stringify({ name: newFloorName }),
      }),
      "Floor added successfully.",
    );
    if (succeeded) setNewFloorName("");
  }

  function beginFloorEdit(floor) {
    setEditingFloorId(floor.id);
    setEditingFloorName(floor.name);
  }

  async function saveFloorEdit(event) {
    event.preventDefault();
    const succeeded = await runAction(
      () => request("/floors/" + editingFloorId, {
        method: "PATCH",
        body: JSON.stringify({ name: editingFloorName }),
      }),
      "Floor updated successfully.",
    );
    if (succeeded) {
      setEditingFloorId("");
      setEditingFloorName("");
    }
  }

  async function moveFloor(floorId, direction) {
    const ids = activeFloors.map((floor) => floor.id);
    const index = ids.indexOf(floorId);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= ids.length) return;

    [ids[index], ids[nextIndex]] = [ids[nextIndex], ids[index]];
    await runAction(
      () => request("/floors/reorder", {
        method: "PATCH",
        body: JSON.stringify({ floorIds: ids }),
      }),
      "Floor display order updated.",
    );
  }

  async function addSpaceType(event) {
    event.preventDefault();
    const succeeded = await runAction(
      () => request("/space-types", {
        method: "POST",
        body: JSON.stringify({ name: newTypeName }),
      }),
      "Custom space type added.",
    );
    if (succeeded) setNewTypeName("");
  }

  function beginTypeEdit(type) {
    setEditingTypeId(type.id);
    setEditingTypeName(type.name);
  }

  async function saveTypeEdit(event) {
    event.preventDefault();
    const succeeded = await runAction(
      () => request("/space-types/" + editingTypeId, {
        method: "PATCH",
        body: JSON.stringify({ name: editingTypeName }),
      }),
      "Custom space type updated.",
    );
    if (succeeded) {
      setEditingTypeId("");
      setEditingTypeName("");
    }
  }

  async function addSpace(event) {
    event.preventDefault();
    if (!selectedFloorId || !selectedSpaceTypeId) {
      setError("Select a floor and space type.");
      return;
    }
    const succeeded = await runAction(
      () => request("/floors/" + selectedFloorId + "/spaces", {
        method: "POST",
        body: JSON.stringify({
          name: newSpaceName,
          description: newSpaceDescription,
          spaceTypeId: selectedSpaceTypeId,
        }),
      }),
      "Space added successfully.",
    );
    if (succeeded) {
      setNewSpaceName("");
      setNewSpaceDescription("");
    }
  }

  async function addBulkSpaces(event) {
    event.preventDefault();
    const names = bulkNames.split(/\r?\n/).map((name) => name.trim()).filter(Boolean);
    if (!selectedFloorId || !selectedSpaceTypeId) {
      setError("Select a floor and space type.");
      return;
    }
    if (!names.length) {
      setError("Enter one or more space names, one per line.");
      return;
    }
    if (names.length > 100) {
      setError("You can add up to 100 spaces in one batch.");
      return;
    }

    const succeeded = await runAction(
      () => request("/floors/" + selectedFloorId + "/spaces", {
        method: "POST",
        body: JSON.stringify({
          spaces: names.map((name) => ({ name, spaceTypeId: selectedSpaceTypeId })),
        }),
      }),
      names.length + " spaces added successfully.",
    );
    if (succeeded) setBulkNames("");
  }

  function beginSpaceEdit(space) {
    setEditingSpace({
      id: space.id,
      name: space.name,
      floorId: space.floorId,
      spaceTypeId: space.spaceTypeId,
      description: space.description || "",
    });
  }

  async function saveSpaceEdit(event) {
    event.preventDefault();
    if (!editingSpace) return;
    const { id, ...changes } = editingSpace;
    const succeeded = await runAction(
      () => request("/spaces/" + id, {
        method: "PATCH",
        body: JSON.stringify(changes),
      }),
      "Space updated successfully.",
    );
    if (succeeded) setEditingSpace(null);
  }

  function requestArchive(kind, item) {
    setConfirmAction({ kind, id: item.id, name: item.name });
  }

  async function confirmArchive() {
    if (!confirmAction) return;
    const { kind, id } = confirmAction;
    let pathSuffix = "";

    if (kind === "floor") pathSuffix = "/floors/" + id + "/archive";
    if (kind === "spaceType") pathSuffix = "/space-types/" + id + "/archive";
    if (kind === "space") pathSuffix = "/spaces/" + id + "/archive";

    const succeeded = await runAction(
      () => request(pathSuffix, { method: "POST" }),
      "Item archived successfully.",
    );
    if (succeeded) setConfirmAction(null);
  }

  if (loading) {
    return (
      <div className="facility-information-page">
        <p className="eyebrow">FACILITYFIX</p>
        <LoadingSpinner label="Loading Facility Information" size="large" />
      </div>
    );
  }

  if (!facility) {
    return (
      <div className="facility-information-page">
        <div className="screen-intro">
          <div>
            <p className="eyebrow">FACILITY PROFILE</p>
            <h2>Facility Information</h2>
          </div>
          <button type="button" className="refresh-button" onClick={() => loadFacility()} disabled={loading}>
            Try again
          </button>
        </div>
        {error && <p className="error-message" role="alert">{error}</p>}
      </div>
    );
  }

  const archivedSpaceTypeCount = spaceTypes.filter((type) => type.status === "archived").length;
  const registeredSpaceTypes = activeSpaceTypes.length;

  return (
    <div className="facility-information-page">
      <div className="screen-intro">
        <div>
          <p className="eyebrow">BUILDING PROFILE</p>
          <h2>Facility Information</h2>
          <p className="section-description">
            Official information and registered locations for this FacilityFix building.
          </p>
        </div>
        <span className="record-count">
          {facility.setupStatus === "complete" ? "Setup complete" : "Setup in progress"}
        </span>
      </div>

      {error && <p className="error-message" role="alert">{error}</p>}
      {notice && <p className="success-message action-success-toast" role="status">{notice}</p>}

      <section className="facility-info-panel">
        <div className="facility-info-panel-heading">
          <div>
            <p className="eyebrow">FACILITY PROFILE</p>
            <h3>Building details</h3>
            <p className="section-description">
              {isManager ? "Maintain the official identity and contact information." : "This information is maintained by the Facility Manager."}
            </p>
          </div>
          {!isManager && <span className="facility-readonly-label">Read only</span>}
        </div>

        {isManager ? (
          <form className="facility-info-form" onSubmit={saveDetails}>
            <label htmlFor="facility-info-name">Official facility name</label>
            <input id="facility-info-name" name="name" value={details.name} onChange={updateDetails} maxLength={150} required />

            <label htmlFor="facility-info-address">Street address</label>
            <input id="facility-info-address" name="address" value={details.address} onChange={updateDetails} maxLength={250} required />

            <div className="facility-setup-field-grid">
              <div>
                <label htmlFor="facility-info-city">City / town</label>
                <input id="facility-info-city" name="city" value={details.city} onChange={updateDetails} maxLength={100} required />
              </div>
              <div>
                <label htmlFor="facility-info-region">Region / state</label>
                <input id="facility-info-region" name="region" value={details.region} onChange={updateDetails} maxLength={100} required />
              </div>
              <div>
                <label htmlFor="facility-info-country">Country</label>
                <input id="facility-info-country" name="country" value={details.country} onChange={updateDetails} maxLength={100} required />
              </div>
            </div>

            <label htmlFor="facility-info-description">Description <span className="facility-optional">(optional)</span></label>
            <textarea id="facility-info-description" name="description" value={details.description} onChange={updateDetails} rows={3} maxLength={800} />

            <div className="facility-setup-field-grid">
              <div>
                <label htmlFor="facility-info-email">Official contact email <span className="facility-optional">(optional)</span></label>
                <input id="facility-info-email" name="contactEmail" type="email" value={details.contactEmail} onChange={updateDetails} maxLength={254} />
              </div>
              <div>
                <label htmlFor="facility-info-phone">Contact phone <span className="facility-optional">(optional)</span></label>
                <input id="facility-info-phone" name="contactPhone" type="tel" value={details.contactPhone} onChange={updateDetails} maxLength={40} />
              </div>
            </div>

            <div className="facility-info-form-actions">
              <button type="submit" disabled={saving}>{saving ? "Saving..." : "Save facility details"}</button>
            </div>
          </form>
        ) : (
          <div className="facility-info-readonly-grid">
            <div><span>Facility name</span><strong>{facility.name}</strong></div>
            <div><span>Address</span><strong>{facility.address}</strong></div>
            <div><span>City / town</span><strong>{facility.city}</strong></div>
            <div><span>Region / state</span><strong>{facility.region}</strong></div>
            <div><span>Country</span><strong>{facility.country}</strong></div>
            {facility.description && <div className="facility-info-readonly-wide"><span>Description</span><p>{facility.description}</p></div>}
            {facility.contactEmail && <div><span>Official contact email</span><strong>{facility.contactEmail}</strong></div>}
            {facility.contactPhone && <div><span>Contact phone</span><strong>{facility.contactPhone}</strong></div>}
          </div>
        )}
      </section>

      <section className="facility-info-panel">
        <div className="facility-info-panel-heading">
          <div>
            <p className="eyebrow">LOCATION STRUCTURE</p>
            <h3>Floors and levels</h3>
            <p className="section-description">Spaces are attached to a stable floor record. Reordering changes display order only.</p>
          </div>
          <span className="facility-info-count">{activeFloors.length} active</span>
        </div>

        {isManager && (
          <form className="facility-setup-inline-form facility-info-add-form" onSubmit={addFloor}>
            <div>
              <label htmlFor="facility-info-new-floor">Add a floor</label>
              <input id="facility-info-new-floor" value={newFloorName} onChange={(event) => setNewFloorName(event.target.value)} placeholder="e.g. Second Floor" maxLength={100} required />
            </div>
            <button type="submit" disabled={saving}>{saving ? "Saving..." : "Add floor"}</button>
          </form>
        )}

        <ManagementListControls
          searchValue={floorSearch}
          onSearchChange={setFloorSearch}
          searchLabel="Search floors"
          searchPlaceholder="Floor name"
          resultCount={filteredFloors.length}
          totalCount={floors.length}
          filters={[
            {
              key: "floor-status",
              label: "Status",
              value: floorStatusFilter,
              onChange: setFloorStatusFilter,
              options: [
                { value: "all", label: "All statuses" },
                { value: "active", label: "Active" },
                { value: "archived", label: "Archived" },
              ],
            },
          ]}
        />

        <div className="facility-info-list">
          {filteredFloors.map((floor) => {
            const floorSpaces = floor.spaces || [];
            const activeSpaceCount = floorSpaces.filter((space) => space.status === "active").length;
            const floorIsEditing = editingFloorId === floor.id;

            return (
              <article className={"facility-info-floor-row" + (floor.status === "archived" ? " is-archived" : "")} key={floor.id}>
                <div className="facility-info-floor-main">
                  <span className="facility-info-order">{floor.status === "active" ? floor.sortOrder + 1 : "—"}</span>
                  <div className="facility-info-floor-content">
                    {floorIsEditing ? (
                      <form className="facility-info-inline-edit" onSubmit={saveFloorEdit}>
                        <input aria-label="Floor name" value={editingFloorName} onChange={(event) => setEditingFloorName(event.target.value)} maxLength={100} required />
                        <button type="submit" disabled={saving}>Save</button>
                        <button type="button" className="secondary-button" onClick={() => setEditingFloorId("")}>Cancel</button>
                      </form>
                    ) : (
                      <>
                        <strong>{floor.name}</strong>
                        <small>{activeSpaceCount} active spaces</small>
                      </>
                    )}
                  </div>
                  <span className={"facility-info-status " + floor.status}>{floor.status === "active" ? "Active" : "Archived"}</span>
                </div>
                {isManager && floor.status === "active" && !floorIsEditing && (
                  <div className="facility-info-row-actions">
                    <button type="button" className="facility-text-button" onClick={() => moveFloor(floor.id, -1)} disabled={saving || activeFloors[0]?.id === floor.id} aria-label={"Move " + floor.name + " up"}>Move up</button>
                    <button type="button" className="facility-text-button" onClick={() => moveFloor(floor.id, 1)} disabled={saving || activeFloors[activeFloors.length - 1]?.id === floor.id} aria-label={"Move " + floor.name + " down"}>Move down</button>
                    <button type="button" className="facility-text-button" onClick={() => beginFloorEdit(floor)}>Rename</button>
                    <button type="button" className="facility-text-button danger" onClick={() => requestArchive("floor", floor)} disabled={saving || activeSpaceCount > 0 || (facility.setupStatus === "complete" && activeFloors.length <= 1)} title={activeSpaceCount ? "Move or archive spaces on this floor first." : ""}>Archive</button>
                  </div>
                )}
              </article>
            );
          })}
          {!floors.length && <p className="empty-state">No floors have been registered.</p>}
          {floors.length > 0 && !filteredFloors.length && (
            <p className="empty-state">No floors match your search and filters.</p>
          )}
        </div>
      </section>

      <section className="facility-info-panel">
        <div className="facility-info-panel-heading">
          <div>
            <p className="eyebrow">SPACE CATEGORIES</p>
            <h3>Space types</h3>
            <p className="section-description">Built-in categories are protected. Manager-created categories can be renamed or archived.</p>
          </div>
          <span className="facility-info-count">{registeredSpaceTypes} active</span>
        </div>

        {isManager && (
          <form className="facility-setup-inline-form facility-info-add-form" onSubmit={addSpaceType}>
            <div>
              <label htmlFor="facility-info-new-type">Add a custom space type</label>
              <input id="facility-info-new-type" value={newTypeName} onChange={(event) => setNewTypeName(event.target.value)} placeholder="e.g. Generator Room" maxLength={80} required />
            </div>
            <button type="submit" disabled={saving}>{saving ? "Saving..." : "Add category"}</button>
          </form>
        )}

        <ManagementListControls
          searchValue={spaceTypeSearch}
          onSearchChange={setSpaceTypeSearch}
          searchLabel="Search space types"
          searchPlaceholder="Category name"
          resultCount={filteredSpaceTypes.length}
          totalCount={spaceTypes.length}
          filters={[
            {
              key: "space-type-status",
              label: "Status",
              value: spaceTypeStatusFilter,
              onChange: setSpaceTypeStatusFilter,
              options: [
                { value: "all", label: "All statuses" },
                { value: "active", label: "Active" },
                { value: "archived", label: "Archived" },
              ],
            },
            {
              key: "space-type-source",
              label: "Category",
              value: spaceTypeSourceFilter,
              onChange: setSpaceTypeSourceFilter,
              options: [
                { value: "all", label: "All categories" },
                { value: "predefined", label: "Built in" },
                { value: "custom", label: "Custom" },
              ],
            },
          ]}
        />

        <div className="facility-info-type-grid">
          {filteredSpaceTypes.map((type) => {
            const activeUseCount = activeSpaces.filter((space) => space.spaceTypeId === type.id).length;
            const isEditing = editingTypeId === type.id;

            return (
              <article className={"facility-info-type-card" + (type.status === "archived" ? " is-archived" : "")} key={type.id}>
                <div className="facility-info-type-title">
                  {isEditing ? (
                    <form className="facility-info-inline-edit" onSubmit={saveTypeEdit}>
                      <input aria-label="Space type name" value={editingTypeName} onChange={(event) => setEditingTypeName(event.target.value)} maxLength={80} required />
                      <button type="submit" disabled={saving}>Save</button>
                      <button type="button" className="secondary-button" onClick={() => setEditingTypeId("")}>Cancel</button>
                    </form>
                  ) : (
                    <>
                      <strong>{type.name}</strong>
                      <span className={"facility-info-source " + type.source}>{type.source === "predefined" ? "Built in" : "Custom"}</span>
                    </>
                  )}
                </div>
                <div className="facility-info-type-footer">
                  <span className={"facility-info-status " + type.status}>{type.status === "active" ? "Active" : "Archived"}</span>
                  <small>{activeUseCount} active spaces</small>
                </div>
                {isManager && type.source === "custom" && type.status === "active" && !isEditing && (
                  <div className="facility-info-row-actions">
                    <button type="button" className="facility-text-button" onClick={() => beginTypeEdit(type)}>Rename</button>
                    <button type="button" className="facility-text-button danger" onClick={() => requestArchive("spaceType", type)} disabled={saving || activeUseCount > 0 || (facility.setupStatus === "complete" && activeSpaceTypes.length <= 1)} title={activeUseCount ? "Reassign or archive spaces using this category first." : (facility.setupStatus === "complete" && activeSpaceTypes.length <= 1) ? "A completed facility must retain at least one active space type." : ""}>Archive</button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
        {spaceTypes.length > 0 && !filteredSpaceTypes.length && (
          <p className="empty-state">No space types match your search and filters.</p>
        )}
        {!spaceTypes.length && <p className="empty-state">No space types have been registered.</p>}
        {isManager && archivedSpaceTypeCount > 0 && <p className="facility-setup-note">Archived categories remain visible to preserve historical references.</p>}
      </section>

      {isManager && (
        <section className="facility-info-panel facility-audit-panel">
          <div className="facility-info-panel-heading">
            <div>
              <p className="eyebrow">MANAGEMENT RECORD</p>
              <h3>Facility and management audit history</h3>
              <p className="section-description">
                Important building, location-catalogue and account-access changes, with the Manager account and time recorded.
              </p>
            </div>
            
          </div>

          {auditError && <p className="error-message" role="alert">{auditError}</p>}
          {!auditEvents.length && !auditLoading && !auditError && (
            <p className="empty-state">No facility or management changes have been recorded yet.</p>
          )}

          {auditEvents.length > 0 && (
            <ol className="facility-audit-list">
              {auditEvents.map((event) => (
                <li className="facility-audit-item" key={event.id}>
                  <div className="facility-audit-heading">
                    <div>
                      <strong>{AUDIT_ACTION_LABELS[event.action] || "Facility change"}</strong>
                      {event.targetName && <span>{event.targetName}</span>}
                    </div>
                    <small>
                      {event.actorName} · {new Date(event.createdAt).toLocaleString()}
                    </small>
                  </div>
                  {event.changes?.length > 0 && (
                    <details className="facility-audit-details">
                      <summary>View recorded changes</summary>
                      <ul>
                        {event.changes.map((change, index) => (
                          <li key={change.field + index}>
                            <span>{change.field.replace(/([A-Z])/g, " $1")}</span>
                            <small>{auditValue(change.before)} → {auditValue(change.after)}</small>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              ))}
            </ol>
          )}

          {auditHasMore && (
            <div className="facility-audit-more">
              <button
                type="button"
                className="secondary-button"
                onClick={() => loadAudit({ cursor: auditCursor, append: true })}
                disabled={auditLoading}
              >
                {auditLoading ? <LoadingSpinner label="Loading" size="small" /> : "Load older activity"}
              </button>
            </div>
          )}
        </section>
      )}

      <section className="facility-info-panel">
        <div className="facility-info-panel-heading">
          <div>
            <p className="eyebrow">REGISTERED LOCATIONS</p>
            <h3>Spaces</h3>
            <p className="section-description">Manage the individual rooms and areas that Reporters can select when submitting maintenance tickets.</p>
          </div>
          <span className="facility-info-count">{activeSpaces.length} active</span>
        </div>

        {isManager && (
          <>
            <div className="facility-setup-field-grid facility-info-space-selectors">
              <div>
                <label htmlFor="facility-info-space-floor">Floor</label>
                <FacilitySelect id="facility-info-space-floor" value={selectedFloorId} onChange={(event) => setSelectedFloorId(event.target.value)}>
                  {activeFloors.map((floor) => <option key={floor.id} value={floor.id}>{floor.name}</option>)}
                </FacilitySelect>
              </div>
              <div>
                <label htmlFor="facility-info-space-type">Space type</label>
                <FacilitySelect id="facility-info-space-type" value={selectedSpaceTypeId} onChange={(event) => setSelectedSpaceTypeId(event.target.value)}>
                  {activeSpaceTypes.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
                </FacilitySelect>
              </div>
            </div>

            <div className="facility-info-space-create-grid">
              <form onSubmit={addSpace}>
                <h4>Add one space</h4>
                <label htmlFor="facility-info-space-name">Space name</label>
                <input id="facility-info-space-name" value={newSpaceName} onChange={(event) => setNewSpaceName(event.target.value)} placeholder="e.g. Men's Washroom" maxLength={120} required />
                <label htmlFor="facility-info-space-description">Description <span className="facility-optional">(optional)</span></label>
                <input id="facility-info-space-description" value={newSpaceDescription} onChange={(event) => setNewSpaceDescription(event.target.value)} maxLength={500} />
                <button type="submit" disabled={saving || !selectedFloorId || !selectedSpaceTypeId}>{saving ? "Saving..." : "Add space"}</button>
              </form>

              <form onSubmit={addBulkSpaces}>
                <h4>Bulk add spaces</h4>
                <label htmlFor="facility-info-bulk-spaces">One name per line</label>
                <textarea id="facility-info-bulk-spaces" rows={5} value={bulkNames} onChange={(event) => setBulkNames(event.target.value)} placeholder={"Room 101\nRoom 102\nRoom 103"} />
                <button type="submit" disabled={saving || !selectedFloorId || !selectedSpaceTypeId}>{saving ? "Saving..." : "Add spaces"}</button>
              </form>
            </div>
          </>
        )}

        <ManagementListControls
          searchValue={spaceSearch}
          onSearchChange={setSpaceSearch}
          searchLabel="Search spaces"
          searchPlaceholder="Space, description or floor"
          resultCount={filteredSpacesCount}
          totalCount={spaces.length}
          filters={[
            {
              key: "space-floor",
              label: "Floor",
              value: spaceFloorFilter,
              onChange: setSpaceFloorFilter,
              options: [
                { value: "all", label: "All floors" },
                ...floors.map((floor) => ({ value: floor.id, label: floor.name })),
              ],
            },
            {
              key: "space-category",
              label: "Space type",
              value: spaceCategoryFilter,
              onChange: setSpaceCategoryFilter,
              options: [
                { value: "all", label: "All types" },
                ...spaceTypes.map((type) => ({ value: type.id, label: type.name })),
              ],
            },
            {
              key: "space-status",
              label: "Status",
              value: spaceStatusFilter,
              onChange: setSpaceStatusFilter,
              options: [
                { value: "all", label: "All statuses" },
                { value: "active", label: "Active" },
                { value: "archived", label: "Archived" },
              ],
            },
          ]}
        />

        <div className="facility-info-space-list">
          {spaceFiltersActive && filteredSpacesCount === 0 && (
            <p className="empty-state">No spaces match your search and filters.</p>
          )}
          {filteredSpaceGroups.map((floor) => (
            <div className="facility-info-space-group" key={floor.id}>
              <h4>{floor.name}</h4>
              {floor.visibleSpaces.length ? (
                <div className="facility-info-list">
                  {floor.visibleSpaces.map((space) => (
                    <article className={"facility-info-space-row" + (space.status === "archived" ? " is-archived" : "")} key={space.id}>
                      {editingSpace?.id === space.id ? (
                        <form className="facility-info-space-edit" onSubmit={saveSpaceEdit}>
                          <div>
                            <label htmlFor={"edit-space-name-" + space.id}>Space name</label>
                            <input id={"edit-space-name-" + space.id} value={editingSpace.name} onChange={(event) => setEditingSpace((current) => ({ ...current, name: event.target.value }))} maxLength={120} required />
                          </div>
                          <div className="facility-setup-field-grid">
                            <div>
                              <label htmlFor={"edit-space-floor-" + space.id}>Floor</label>
                              <FacilitySelect id={"edit-space-floor-" + space.id} value={editingSpace.floorId} onChange={(event) => setEditingSpace((current) => ({ ...current, floorId: event.target.value }))}>
                                {activeFloors.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                              </FacilitySelect>
                            </div>
                            <div>
                              <label htmlFor={"edit-space-type-" + space.id}>Space type</label>
                              <FacilitySelect id={"edit-space-type-" + space.id} value={editingSpace.spaceTypeId} onChange={(event) => setEditingSpace((current) => ({ ...current, spaceTypeId: event.target.value }))}>
                                {activeSpaceTypes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                              </FacilitySelect>
                            </div>
                          </div>
                          <label htmlFor={"edit-space-description-" + space.id}>Description</label>
                          <input id={"edit-space-description-" + space.id} value={editingSpace.description} onChange={(event) => setEditingSpace((current) => ({ ...current, description: event.target.value }))} maxLength={500} />
                          <div className="facility-info-row-actions">
                            <button type="submit" disabled={saving}>Save changes</button>
                            <button type="button" className="secondary-button" onClick={() => setEditingSpace(null)}>Cancel</button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="facility-info-space-main">
                            <div>
                              <strong>{space.name}</strong>
                              <small>{space.spaceTypeName} · {floor.name}</small>
                              {space.description && <p>{space.description}</p>}
                            </div>
                            <span className={"facility-info-status " + space.status}>{space.status === "active" ? "Active" : "Archived"}</span>
                          </div>
                          {isManager && space.status === "active" && (
                            <div className="facility-info-row-actions">
                              <button type="button" className="facility-text-button" onClick={() => beginSpaceEdit({ ...space, floorId: floor.id })}>Edit / move</button>
                              <button type="button" className="facility-text-button danger" onClick={() => requestArchive("space", space)} disabled={saving || (facility.setupStatus === "complete" && activeSpaces.length <= 1)}>Archive</button>
                            </div>
                          )}
                        </>
                      )}
                    </article>
                  ))}
                </div>
              ) : <p className="empty-state">No spaces registered on this floor.</p>}
            </div>
          ))}
          {!floors.length && <p className="empty-state">No floors have been registered.</p>}
        </div>

        {!isManager && <p className="facility-setup-note">The Facility Manager maintains this location catalogue. Contact the Manager if a location needs to be added or corrected.</p>}
      </section>

      <ConfirmationModal
        open={Boolean(confirmAction)}
        title={
          confirmAction?.kind === "floor"
            ? "Archive this floor?"
            : confirmAction?.kind === "spaceType"
              ? "Archive this space type?"
              : "Archive this space?"
        }
        description={
          confirmAction?.kind === "floor"
            ? "The floor will no longer be available for new tickets. Existing historical references will be retained. Active spaces must be moved or archived first."
            : confirmAction?.kind === "spaceType"
              ? "This category will no longer be available for new spaces. Historical references will be retained. Reassign or archive its active spaces first."
              : "This space will no longer be available for new ticket submissions. Existing historical references will be retained."
        }
        confirmLabel="Archive"
        cancelLabel="Cancel"
        onConfirm={confirmArchive}
        onCancel={() => setConfirmAction(null)}
        isLoading={saving}
        variant="danger"
      />
    </div>
  );
}

export default FacilityInformationPage;
