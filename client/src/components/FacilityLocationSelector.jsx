import FacilitySelect from "./FacilitySelect";
import { API_URLS } from "../config/api";
import { useEffect, useMemo, useState } from "react";

const EMPTY_SELECTION = {
  locationType: "registered",
  floorId: "",
  spaceTypeId: "",
  spaceId: "",
  unlistedLocationDescription: "",
};

function FacilityLocationSelector({ token, value, onChange, disabled = false }) {
  const [facility, setFacility] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");

  const selection = { ...EMPTY_SELECTION, ...(value || {}) };

  useEffect(() => {
    const controller = new AbortController();

    async function loadFacility() {
      try {
        const response = await fetch(API_URLS.facility, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Could not load facility locations.");
        }

        if (!data.facility || data.facility.setupStatus !== "complete") {
          throw new Error("The Facility Manager must complete facility setup before locations can be selected.");
        }

        setFacility(data.facility);
      } catch (error) {
        if (error.name !== "AbortError") {
          setLoadError(error.message || "Could not load facility locations.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    if (token) loadFacility();

    return () => controller.abort();
  }, [token]);

  const activeFloors = useMemo(
    () => (facility?.floors || []).filter((floor) => floor.status === "active"),
    [facility],
  );

  const activeSpaceTypes = useMemo(
    () => (facility?.spaceTypes || []).filter((type) => type.status === "active"),
    [facility],
  );

  const selectedFloor = activeFloors.find((floor) => floor.id === selection.floorId);
  const matchingSpaces = (selectedFloor?.spaces || []).filter((space) => (
    space.status === "active" &&
    space.spaceTypeId === selection.spaceTypeId &&
    space.name.toLowerCase().includes(search.trim().toLowerCase())
  ));

  function updateSelection(patch) {
    onChange({ ...selection, ...patch });
  }

  function changeLocationType(event) {
    const locationType = event.target.value;
    setSearch("");
    onChange({
      ...EMPTY_SELECTION,
      locationType,
    });
  }

  return (
    <section className="facility-location-selector" aria-label="Ticket location">
      <div className="facility-location-heading">
        <strong>Where did the issue occur?</strong>
        <span>Select a registered location or report one that is missing.</span>
      </div>

      <label htmlFor="ticket-location-method">Location method</label>
      <FacilitySelect
        id="ticket-location-method"
        value={selection.locationType}
        onChange={changeLocationType}
        disabled={disabled}
      >
        <option value="registered">Choose a registered location</option>
        <option value="unlisted">Location not listed</option>
      </FacilitySelect>

      {selection.locationType === "registered" ? (
        <>
          {loading ? (
            <p className="facility-location-message">Loading registered locations...</p>
          ) : loadError ? (
            <p className="error-message" role="alert">{loadError}</p>
          ) : activeFloors.length === 0 || activeSpaceTypes.length === 0 ? (
            <p className="facility-location-message">No active floors or space categories are available. Contact the Facility Manager or use “Location not listed”.</p>
          ) : (
            <div className="facility-location-grid">
              <div>
                <label htmlFor="ticket-location-floor">Floor / level</label>
                <FacilitySelect
                  id="ticket-location-floor"
                  value={selection.floorId}
                  onChange={(event) => {
                    setSearch("");
                    updateSelection({ floorId: event.target.value, spaceId: "" });
                  }}
                  disabled={disabled}
                  required
                >
                  <option value="">Select a floor</option>
                  {activeFloors.map((floor) => (
                    <option key={floor.id} value={floor.id}>{floor.name}</option>
                  ))}
                </FacilitySelect>
              </div>

              <div>
                <label htmlFor="ticket-location-type">Space type</label>
                <FacilitySelect
                  id="ticket-location-type"
                  value={selection.spaceTypeId}
                  onChange={(event) => updateSelection({ spaceTypeId: event.target.value, spaceId: "" })}
                  disabled={disabled || !selection.floorId}
                  required
                >
                  <option value="">Select a space type</option>
                  {activeSpaceTypes.map((type) => (
                    <option key={type.id} value={type.id}>{type.name}</option>
                  ))}
                </FacilitySelect>
              </div>

              <div className="facility-location-space-field">
                <label htmlFor="ticket-location-search">Search spaces</label>
                <input
                  id="ticket-location-search"
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by room or area name"
                  disabled={disabled || !selection.floorId || !selection.spaceTypeId}
                />
                <label htmlFor="ticket-location-space">Specific space</label>
                <FacilitySelect
                  id="ticket-location-space"
                  value={selection.spaceId}
                  onChange={(event) => updateSelection({ spaceId: event.target.value })}
                  disabled={disabled || !selection.floorId || !selection.spaceTypeId}
                  required
                >
                  <option value="">Select a space</option>
                  {matchingSpaces.map((space) => (
                    <option key={space.id} value={space.id}>{space.name}</option>
                  ))}
                </FacilitySelect>
                {selection.floorId && selection.spaceTypeId && matchingSpaces.length === 0 && (
                  <p className="facility-location-message">No matching active spaces. Try another search or report the location as not listed.</p>
                )}
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="facility-location-unlisted">
          <label htmlFor="ticket-unlisted-location">Describe the location</label>
          <textarea
            id="ticket-unlisted-location"
            value={selection.unlistedLocationDescription}
            onChange={(event) => updateSelection({ unlistedLocationDescription: event.target.value })}
            placeholder="Describe where the issue is, such as an area beside the main entrance."
            maxLength={500}
            rows={3}
            disabled={disabled}
            required
          />
          <small>The Manager will review this location separately. You can still submit your maintenance report.</small>
        </div>
      )}
    </section>
  );
}

export default FacilityLocationSelector;
