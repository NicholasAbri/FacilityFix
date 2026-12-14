import { useEffect, useId, useRef, useState } from "react";
import FacilitySelect from "./FacilitySelect";

function ManagementListControls({
  searchValue,
  onSearchChange,
  searchPlaceholder = "Search records...",
  filters = [],
  onFilterChange,
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const controlId = useId();
  const filterButtonRef = useRef(null);
  const dialogRef = useRef(null);

  const activeFilterCount = filters.filter(
    (filter) => String(filter.value ?? filter.defaultValue ?? "") !== String(filter.defaultValue ?? ""),
  ).length;

  useEffect(() => {
    if (!filtersOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event) {
      if (event.key === "Escape" && event.defaultPrevented) return;

      if (event.key === "Escape") {
        event.preventDefault();
        setFiltersOpen(false);
        filterButtonRef.current?.focus();
        return;
      }

      if (event.key !== "Tab") return;

      const focusable = dialogRef.current?.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), [role="combobox"]:not([disabled])',
      );
      if (!focusable?.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    const firstControl = dialogRef.current?.querySelector(
      'button:not([disabled]), input:not([disabled]), [role="combobox"]:not([disabled])',
    );
    firstControl?.focus();

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [filtersOpen]);

  function changeFilter(key, value) {
    onFilterChange?.(key, value);
  }

  function resetFilters() {
    onSearchChange?.("");
    filters.forEach((filter) => {
      onFilterChange?.(filter.key, filter.defaultValue ?? "");
    });
  }

  function closeFilters() {
    setFiltersOpen(false);
    filterButtonRef.current?.focus();
  }

  return (
    <div className="management-list-controls">
      <label className="management-search-field">
        <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
          <circle cx="8.8" cy="8.8" r="5.7" />
          <path d="m13.1 13.1 4 4" />
        </svg>
        <input
          type="search"
          value={searchValue}
          onChange={(event) => onSearchChange?.(event.target.value)}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
        />
      </label>

      {filters.length > 0 && (
        <>
          <div className="management-inline-filters">
            {filters.map((filter) => (
              <label className="management-filter-field" key={filter.key}>
                <span>{filter.label}</span>
                <FacilitySelect
                  id={`${controlId}-desktop-${filter.key}`}
                  value={filter.value ?? filter.defaultValue ?? ""}
                  onChange={(event) => changeFilter(filter.key, event.target.value)}
                >
                  {filter.options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </FacilitySelect>
              </label>
            ))}
          </div>

          <button
            ref={filterButtonRef}
            type="button"
            className="management-mobile-filter-button"
            aria-haspopup="dialog"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen(true)}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
              <path d="M3 5h14M5.5 10h9M8 15h4" />
            </svg>
            Filters
            {activeFilterCount > 0 && (
              <span className="management-filter-count">{activeFilterCount}</span>
            )}
          </button>

          {filtersOpen && (
            <div
              className="management-filter-backdrop"
              role="presentation"
              onClick={closeFilters}
            >
              <section
                ref={dialogRef}
                className="management-filter-sheet"
                role="dialog"
                aria-modal="true"
                aria-labelledby={`${controlId}-filter-title`}
                onClick={(event) => event.stopPropagation()}
              >
                <div className="management-filter-sheet-heading">
                  <div>
                    <p className="eyebrow">REFINE RESULTS</p>
                    <h3 id={`${controlId}-filter-title`}>Filters</h3>
                  </div>
                  <button
                    type="button"
                    className="management-filter-close"
                    aria-label="Close filters"
                    onClick={closeFilters}
                  >
                    ×
                  </button>
                </div>

                <div className="management-filter-sheet-fields">
                  {filters.map((filter) => (
                    <label className="management-filter-field" key={filter.key}>
                      <span>{filter.label}</span>
                      <FacilitySelect
                        id={`${controlId}-mobile-${filter.key}`}
                        value={filter.value ?? filter.defaultValue ?? ""}
                        onChange={(event) => changeFilter(filter.key, event.target.value)}
                      >
                        {filter.options.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </FacilitySelect>
                    </label>
                  ))}
                </div>

                <div className="management-filter-sheet-actions">
                  <button type="button" className="secondary-button" onClick={resetFilters}>
                    Reset
                  </button>
                  <button type="button" onClick={closeFilters}>
                    Show results
                  </button>
                </div>
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default ManagementListControls;
