import React from 'react';
import { useSpring } from 'framer-motion';

export interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  suffix?: string;
  className?: string;
  style?: React.CSSProperties;
}

export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  decimals = 1,
  suffix = '',
  className,
  style
}) => {
  const spring = useSpring(value, { stiffness: 220, damping: 26, mass: 0.8 });
  const [display, setDisplay] = React.useState(() =>
    Number.isFinite(value) ? value.toFixed(decimals) : '--'
  );

  React.useEffect(() => {
    if (Number.isFinite(value)) {
      spring.set(value);
    }
  }, [value, spring]);

  React.useEffect(() => {
    const unsub = spring.on('change', (latest) => {
      if (Number.isFinite(latest)) {
        setDisplay(latest.toFixed(decimals));
      }
    });
    return () => unsub();
  }, [spring, decimals]);

  return (
    <span
      className={['score-num', className].filter(Boolean).join(' ')}
      style={{
        fontFamily: 'var(--score-font-family)',
        fontVariantNumeric: 'tabular-nums',
        ...style
      }}
    >
      {display}
      {suffix}
    </span>
  );
};
