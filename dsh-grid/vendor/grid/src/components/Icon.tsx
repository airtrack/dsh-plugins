import type { SVGProps } from 'react';

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: string;
  size?: number;
}

export function Icon({ name, size = 16, className = '', ...props }: IconProps) {
  return (
    <svg
      className={`icon ${className}`.trim()}
      width={size}
      height={size}
      aria-hidden="true"
      {...props}
    >
      <use href={`#grid-i-${name}`} />
    </svg>
  );
}
