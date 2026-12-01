import React from 'react';

interface ScoreSliderProps {
  label: string;
  value: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

export function ScoreSlider({ label, value, max, step, disabled, onChange }: ScoreSliderProps) {
  const input = React.useRef<HTMLInputElement>(null);
  const track = React.useRef<HTMLDivElement>(null);
  const drag = React.useRef<{ id: number; x: number; value: number; width: number; lastValue: number } | null>(null);
  const [dragging, setDragging] = React.useState(false);

  const stopDrag = () => {
    drag.current = null;
    setDragging(false);
  };

  return (
    <div className="score-slider" data-dragging={dragging} data-disabled={disabled}>
      <input
        ref={input}
        className="score-slider-input"
        type="range"
        aria-label={label}
        min={0}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
      />
      <div
        ref={track}
        className="score-slider-track"
        aria-hidden="true"
        style={{ '--score-progress': `${(value / max) * 100}%` } as React.CSSProperties}
      >
        <span
          className="score-slider-thumb"
          onPointerDown={(event) => {
            if (disabled || event.button !== 0 || drag.current || !track.current) return;
            const width = track.current.getBoundingClientRect().width;
            if (!width) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            input.current?.focus({ preventScroll: true });
            drag.current = { id: event.pointerId, x: event.clientX, value, width, lastValue: value };
            setDragging(true);
          }}
          onPointerMove={(event) => {
            const start = drag.current;
            if (disabled || !start || start.id !== event.pointerId) return;
            const raw = start.value + ((event.clientX - start.x) / start.width) * max;
            const next = Math.min(max, Math.max(0, Math.round(raw / step) * step));
            if (next !== start.lastValue) {
              start.lastValue = next;
              onChange(next);
            }
          }}
          onLostPointerCapture={stopDrag}
        />
      </div>
    </div>
  );
}
