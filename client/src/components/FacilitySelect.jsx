import {
  Children,
  isValidElement,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

function getNodeText(node) {
  if (node === null || node === undefined || typeof node === "boolean") {
    return "";
  }

  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }

  if (Array.isArray(node)) {
    return node.map(getNodeText).join("");
  }

  if (isValidElement(node)) {
    return getNodeText(node.props.children);
  }

  return "";
}

function getOptionValue(option) {
  const text = getNodeText(option.props.children);
  return String(option.props.value ?? text);
}

function getFirstEnabledIndex(options, direction = 1) {
  if (direction >= 0) {
    return options.findIndex((option) => !option.disabled);
  }

  for (let index = options.length - 1; index >= 0; index -= 1) {
    if (!options[index].disabled) return index;
  }

  return -1;
}

function getNextEnabledIndex(options, currentIndex, direction) {
  if (!options.length) return -1;

  for (let step = 1; step <= options.length; step += 1) {
    const index = (currentIndex + direction * step + options.length) % options.length;
    if (!options[index].disabled) return index;
  }

  return -1;
}

function FacilitySelect({
  id,
  name,
  value,
  defaultValue,
  onChange,
  disabled = false,
  required = false,
  className = "",
  placeholder = "Select an option",
  children,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedBy,
}) {
  const generatedId = useId();
  const controlId = id || `facility-select-${generatedId}`;
  const listboxId = `${controlId}-options`;
  const wrapperRef = useRef(null);
  const triggerRef = useRef(null);
  const optionRefs = useRef([]);
  const typeaheadRef = useRef("");
  const typeaheadTimerRef = useRef(null);

  const options = useMemo(
    () =>
      Children.toArray(children)
        .filter((child) => isValidElement(child) && child.type === "option")
        .map((child, index) => ({
          key: child.key ?? `${getOptionValue(child)}-${index}`,
          value: getOptionValue(child),
          label: child.props.children,
          text: getNodeText(child.props.children).trim(),
          disabled: Boolean(child.props.disabled),
        })),
    [children],
  );

  const initialValue = defaultValue !== undefined
    ? String(defaultValue ?? "")
    : options[0]?.value ?? "";

  const [internalValue, setInternalValue] = useState(initialValue);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [invalid, setInvalid] = useState(false);

  const selectedValue = value !== undefined
    ? String(value ?? "")
    : internalValue;
  const selectedOption = options.find((option) => option.value === selectedValue);
  const displayLabel = selectedOption?.label ?? placeholder;

  useEffect(() => {
    if (!open) return undefined;

    function handleOutsidePointer(event) {
      if (!wrapperRef.current?.contains(event.target)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    }

    document.addEventListener("pointerdown", handleOutsidePointer);
    return () => document.removeEventListener("pointerdown", handleOutsidePointer);
  }, [open]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    optionRefs.current[activeIndex]?.scrollIntoView?.({ block: "nearest" });
  }, [open, activeIndex]);

  useEffect(
    () => () => {
      if (typeaheadTimerRef.current) {
        clearTimeout(typeaheadTimerRef.current);
      }
    },
    [],
  );

  function openMenu(direction = 1) {
    const selectedIndex = options.findIndex(
      (option) => option.value === selectedValue && !option.disabled,
    );
    const nextIndex = selectedIndex >= 0
      ? selectedIndex
      : getFirstEnabledIndex(options, direction);

    setActiveIndex(nextIndex);
    setOpen(true);
  }

  function closeMenu(restoreFocus = false) {
    setOpen(false);
    setActiveIndex(-1);
    if (restoreFocus) triggerRef.current?.focus();
  }

  function chooseOption(option) {
    if (!option || option.disabled || disabled) return;

    if (value === undefined) {
      setInternalValue(option.value);
    }

    setInvalid(false);
    onChange?.({
      target: {
        id: controlId,
        name: name || "",
        value: option.value,
      },
      currentTarget: {
        id: controlId,
        name: name || "",
        value: option.value,
      },
    });

    closeMenu(true);
  }

  function handleKeyDown(event) {
    if (disabled) return;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;

      if (!open) {
        openMenu(direction);
      } else {
        const nextIndex = getNextEnabledIndex(options, activeIndex, direction);
        setActiveIndex(nextIndex);
      }
      return;
    }

    if (event.key === "Home" || event.key === "End") {
      if (!open) return;
      event.preventDefault();
      setActiveIndex(
        event.key === "Home"
          ? getFirstEnabledIndex(options, 1)
          : getFirstEnabledIndex(options, -1),
      );
      return;
    }

    if (event.key === "Escape" && open) {
      event.preventDefault();
      closeMenu(true);
      return;
    }

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!open) {
        openMenu();
      } else if (activeIndex >= 0) {
        chooseOption(options[activeIndex]);
      }
      return;
    }

    if (
      open &&
      event.key.length === 1 &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      const nextSearch = `${typeaheadRef.current}${event.key.toLocaleLowerCase()}`;
      typeaheadRef.current = nextSearch;

      if (typeaheadTimerRef.current) {
        clearTimeout(typeaheadTimerRef.current);
      }
      typeaheadTimerRef.current = setTimeout(() => {
        typeaheadRef.current = "";
      }, 650);

      const startIndex = activeIndex >= 0 ? activeIndex : -1;
      for (let step = 1; step <= options.length; step += 1) {
        const index = (startIndex + step + options.length) % options.length;
        const option = options[index];
        if (!option.disabled && option.text.toLocaleLowerCase().startsWith(nextSearch)) {
          setActiveIndex(index);
          break;
        }
      }
    }
  }

  function handleInvalid(event) {
    event.preventDefault();
    setInvalid(true);
    triggerRef.current?.focus();
    openMenu();
  }

  return (
    <div
      ref={wrapperRef}
      className={`facility-select ${className}`.trim()}
      data-open={open ? "true" : "false"}
    >
      {name && (
        <input
          type="hidden"
          name={name}
          value={selectedValue}
          disabled={disabled}
        />
      )}

      {required && (
        <input
          className="facility-select-validation"
          type="text"
          value={selectedValue}
          required
          disabled={disabled}
          tabIndex={-1}
          aria-hidden="true"
          onChange={() => {}}
          onInvalid={handleInvalid}
        />
      )}

      <button
        ref={triggerRef}
        id={controlId}
        type="button"
        className={`facility-select-trigger ${invalid ? "is-invalid" : ""}`}
        role="combobox"
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={
          open && activeIndex >= 0
            ? `${listboxId}-option-${activeIndex}`
            : undefined
        }
        aria-required={required || undefined}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        onClick={() => {
          if (open) closeMenu();
          else openMenu();
        }}
        onKeyDown={handleKeyDown}
        onBlur={(event) => {
          if (!wrapperRef.current?.contains(event.relatedTarget)) {
            closeMenu();
          }
        }}
      >
        <span className={selectedOption ? "facility-select-value" : "facility-select-placeholder"}>
          {displayLabel}
        </span>
        <span className={`facility-select-chevron ${open ? "is-open" : ""}`} aria-hidden="true" />
      </button>

      {open && (
        <div
          id={listboxId}
          className="facility-select-menu"
          role="listbox"
          aria-labelledby={controlId}
        >
          {options.map((option, index) => {
            const selected = option.value === selectedValue;
            const active = index === activeIndex;

            return (
              <div
                key={option.key}
                ref={(element) => {
                  optionRefs.current[index] = element;
                }}
                id={`${listboxId}-option-${index}`}
                className={[
                  "facility-select-option",
                  selected ? "is-selected" : "",
                  active ? "is-active" : "",
                  option.disabled ? "is-disabled" : "",
                ].filter(Boolean).join(" ")}
                role="option"
                aria-selected={selected}
                aria-disabled={option.disabled || undefined}
                onMouseEnter={() => {
                  if (!option.disabled) setActiveIndex(index);
                }}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => chooseOption(option)}
              >
                <span>{option.label}</span>
                {selected && <span className="facility-select-check" aria-hidden="true">✓</span>}
              </div>
            );
          })}
          {options.length === 0 && (
            <div className="facility-select-empty">No options available</div>
          )}
        </div>
      )}
    </div>
  );
}

export default FacilitySelect;
