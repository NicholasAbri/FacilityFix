import FacilitySelect from "./FacilitySelect";

function TicketListControls({
  searchValue,
  onSearchChange,
  urgencyValue,
  onUrgencyChange,
  resultCount,
  totalCount,
  searchPlaceholder = "Ticket number, location or description",
  className = "",
}) {
  return (
    <div className={`ticket-list-controls ${className}`.trim()} role="search">
      <label className="ticket-list-search">
        <span>Search tickets</span>
        <input
          type="search"
          value={searchValue}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={searchPlaceholder}
          autoComplete="off"
        />
      </label>

      <label className="ticket-list-urgency">
        <span>Urgency</span>
        <FacilitySelect
          value={urgencyValue}
          onChange={(event) => onUrgencyChange(event.target.value)}
          aria-label="Filter tickets by urgency"
        >
          <option value="">All urgency</option>
          <option value="Not urgent">Not urgent</option>
          <option value="Needs attention soon">Needs attention soon</option>
          <option value="Urgent">Urgent</option>
        </FacilitySelect>
      </label>

      <p className="ticket-list-result-count" aria-live="polite">
        Showing <strong>{resultCount.toLocaleString()}</strong> of{" "}
        <strong>{totalCount.toLocaleString()}</strong>
      </p>
    </div>
  );
}

export default TicketListControls;
