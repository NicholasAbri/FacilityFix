import FacilitySelect from "./FacilitySelect";

function ManagementListControls({
  searchValue,
  onSearchChange,
  searchLabel = "Search records",
  searchPlaceholder = "Search by name or email",
  filters = [],
  resultCount,
  totalCount,
}) {
  return (
    <div className="management-list-controls" role="search">
      <label className="ticket-list-search">
        <span>{searchLabel}</span>
        <input
          type="search"
          value={searchValue}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={searchPlaceholder}
          autoComplete="off"
        />
      </label>

      {filters.map((filter) => (
        <label className="management-list-filter" key={filter.key}>
          <span>{filter.label}</span>
          <FacilitySelect
            value={filter.value}
            onChange={(event) => filter.onChange(event.target.value)}
            aria-label={filter.label}
          >
            {filter.options.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </FacilitySelect>
        </label>
      ))}

      <p className="ticket-list-result-count" aria-live="polite">
        Showing <strong>{resultCount.toLocaleString()}</strong> of{" "}
        <strong>{totalCount.toLocaleString()}</strong>
      </p>
    </div>
  );
}

export default ManagementListControls;
