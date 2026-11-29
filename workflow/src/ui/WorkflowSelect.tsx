'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';

export interface WorkflowSelectOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface WorkflowSelectProps {
  id?: string;
  labelId?: string;
  ariaLabel?: string;
  value: string;
  onChange: (value: string) => void;
  options: WorkflowSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  variant?: 'surface' | 'background';
  align?: 'left' | 'right';
  wrapperClassName?: string;
  className?: string;
  menuClassName?: string;
}

const DEFAULT_LIST_MAX_HEIGHT = 260;
const MIN_LIST_MAX_HEIGHT = 96;
const VIEWPORT_PADDING = 16;
const MENU_GAP = 6;
const MENU_CHROME_HEIGHT = 14;

export function WorkflowSelect({
  id,
  labelId,
  ariaLabel,
  value,
  onChange,
  options,
  placeholder = '请选择',
  disabled = false,
  size = 'md',
  variant = 'surface',
  align = 'left',
  wrapperClassName = 'w-full',
  className = '',
  menuClassName = '',
}: WorkflowSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [listMaxHeight, setListMaxHeight] = useState(DEFAULT_LIST_MAX_HEIGHT);
  const [activeIndex, setActiveIndex] = useState(-1);

  const reactId = useId();
  const triggerId = id ?? `wf-select-${reactId}`;
  const listboxId = `${triggerId}-listbox`;
  const valueId = `${triggerId}-value`;

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const selectedIndex = options.findIndex((opt) => opt.value === value);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const findEnabledIndex = useCallback(
    (start: number, step: 1 | -1) => {
      if (options.length === 0) return -1;
      for (let offset = 0; offset < options.length; offset += 1) {
        const idx = (start + offset * step + options.length) % options.length;
        if (!options[idx]?.disabled) {
          return idx;
        }
      }
      return -1;
    },
    [options],
  );

  const updateMenuGeometry = useCallback(() => {
    if (!containerRef.current || typeof window === 'undefined') return;
    const rect = containerRef.current.getBoundingClientRect();
    const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - VIEWPORT_PADDING - MENU_GAP);
    const spaceAbove = Math.max(0, rect.top - VIEWPORT_PADDING - MENU_GAP);
    const shouldOpenUpward =
      spaceBelow < DEFAULT_LIST_MAX_HEIGHT + MENU_CHROME_HEIGHT && spaceAbove > spaceBelow;
    const availableHeight = (shouldOpenUpward ? spaceAbove : spaceBelow) - MENU_CHROME_HEIGHT;
    const clampedHeight = Math.max(
      MIN_LIST_MAX_HEIGHT,
      Math.min(DEFAULT_LIST_MAX_HEIGHT, availableHeight),
    );
    setOpenUpward(shouldOpenUpward);
    setListMaxHeight(clampedHeight);
  }, []);

  const openMenu = useCallback(
    (focusInitialOption = false) => {
      if (disabled) return;
      updateMenuGeometry();
      const initialIndex =
        selectedIndex >= 0 && !options[selectedIndex]?.disabled
          ? selectedIndex
          : findEnabledIndex(0, 1);
      setActiveIndex(initialIndex);
      setIsOpen(true);
      if (focusInitialOption && initialIndex >= 0) {
        requestAnimationFrame(() => {
          optionRefs.current[initialIndex]?.focus();
        });
      }
    },
    [disabled, findEnabledIndex, options, selectedIndex, updateMenuGeometry],
  );

  const closeMenu = useCallback((restoreFocus = false) => {
    setIsOpen(false);
    setActiveIndex(-1);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const commitOption = useCallback(
    (option: WorkflowSelectOption) => {
      if (option.disabled) return;
      onChange(option.value);
      closeMenu(true);
    },
    [closeMenu, onChange],
  );

  useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        closeMenu(false);
      }
    }

    function handleScroll(event: Event) {
      if (event.target instanceof Node && containerRef.current?.contains(event.target)) {
        return;
      }
      updateMenuGeometry();
    }

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('resize', updateMenuGeometry);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('resize', updateMenuGeometry);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [closeMenu, isOpen, updateMenuGeometry]);

  useEffect(() => {
    if (!isOpen || activeIndex < 0) return;
    optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, isOpen]);

  const moveFocusToOption = (idx: number) => {
    if (idx < 0) return;
    setActiveIndex(idx);
    optionRefs.current[idx]?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement | HTMLDivElement>) => {
    if (disabled) return;

    switch (event.key) {
      case 'ArrowDown': {
        event.preventDefault();
        if (!isOpen) {
          openMenu(true);
          return;
        }
        moveFocusToOption(findEnabledIndex(activeIndex < 0 ? 0 : activeIndex + 1, 1));
        break;
      }
      case 'ArrowUp': {
        event.preventDefault();
        if (!isOpen) {
          openMenu(true);
          return;
        }
        moveFocusToOption(
          findEnabledIndex(activeIndex < 0 ? options.length - 1 : activeIndex - 1, -1),
        );
        break;
      }
      case 'Home': {
        if (!isOpen) return;
        event.preventDefault();
        moveFocusToOption(findEnabledIndex(0, 1));
        break;
      }
      case 'End': {
        if (!isOpen) return;
        event.preventDefault();
        moveFocusToOption(findEnabledIndex(options.length - 1, -1));
        break;
      }
      case 'Escape': {
        if (!isOpen) return;
        event.preventDefault();
        closeMenu(true);
        break;
      }
      case 'Tab': {
        if (isOpen) {
          closeMenu(false);
        }
        break;
      }
    }
  };

  const sizeClass = size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-3 py-2 text-sm';
  const variantClass =
    variant === 'background'
      ? 'bg-[var(--portal-color-background)]'
      : 'bg-[var(--portal-color-surface)]';

  return (
    <div ref={containerRef} className={`relative text-left ${wrapperClassName}`}>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        disabled={disabled}
        onClick={() => (isOpen ? closeMenu(false) : openMenu(false))}
        onKeyDown={handleKeyDown}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-label={!labelId ? ariaLabel : undefined}
        aria-labelledby={labelId ? `${labelId} ${valueId}` : undefined}
        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-[var(--portal-color-border)] ${variantClass} ${sizeClass} text-left text-[var(--portal-color-text)] shadow-xs transition-all hover:border-[var(--portal-color-primary)] focus-visible:border-[var(--portal-color-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--portal-color-primary)]/25 disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      >
        <span
          id={valueId}
          className={`min-w-0 flex-1 truncate ${
            selectedOption && selectedOption.value !== ''
              ? 'text-[var(--portal-color-text)]'
              : 'text-[var(--portal-color-text-secondary)]'
          }`}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`h-4 w-4 shrink-0 text-[var(--portal-color-text-tertiary)] transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-[var(--portal-color-primary)]' : ''
          }`}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {isOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={!labelId ? ariaLabel : undefined}
          aria-labelledby={labelId}
          onKeyDown={handleKeyDown}
          className={`absolute z-50 w-full min-w-full rounded-xl border border-[var(--portal-color-border)] bg-[var(--portal-color-surface)]/95 py-1.5 shadow-xl ring-1 ring-black/5 backdrop-blur-md ${
            align === 'right' ? 'right-0' : 'left-0'
          } ${openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'} ${menuClassName}`}
        >
          <div
            className="space-y-0.5 overflow-y-auto overscroll-contain px-1"
            style={{ maxHeight: `${listMaxHeight}px`, overflowY: 'auto' }}
          >
            {options.map((option, idx) => {
              const isSelected = option.value === value;
              const isHighlighted = idx === activeIndex;
              return (
                <button
                  key={option.value}
                  id={`${triggerId}-option-${idx}`}
                  ref={(el) => {
                    optionRefs.current[idx] = el;
                  }}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  disabled={option.disabled}
                  aria-selected={isSelected}
                  onMouseEnter={() => {
                    if (!option.disabled) setActiveIndex(idx);
                  }}
                  onClick={() => commitOption(option)}
                  className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                    isSelected
                      ? 'bg-[var(--portal-color-surface-alt)] font-semibold text-[var(--portal-color-primary)]'
                      : option.disabled
                        ? 'cursor-not-allowed text-[var(--portal-color-text-tertiary)] opacity-40'
                        : isHighlighted
                          ? 'bg-[var(--portal-color-surface-alt)] text-[var(--portal-color-text)]'
                          : 'text-[var(--portal-color-text)] hover:bg-[var(--portal-color-surface-alt)]'
                  }`}
                >
                  {isSelected ? (
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="h-3.5 w-3.5 shrink-0 text-[var(--portal-color-primary)]"
                    >
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  ) : (
                    <span className="w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span className="min-w-0 flex-1 break-words">
                    <span>{option.label}</span>
                    {option.description && (
                      <span
                        className={`ml-1.5 font-normal ${
                          isSelected
                            ? 'text-[var(--portal-color-primary)]/80'
                            : 'text-[var(--portal-color-text-tertiary)]'
                        }`}
                      >
                        {option.description}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
