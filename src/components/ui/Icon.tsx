import type { ReactElement, SVGProps } from "react";
import { ICON_SHAPES, type IconName, type IconShape } from "./iconShapes";

export type { IconName } from "./iconShapes";

interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
  size?: number;
}

export function Icon({
  name,
  size = 20,
  className = "",
  ...rest
}: IconProps): ReactElement {
  const shapes: readonly IconShape[] = ICON_SHAPES[name];
  return (
    <svg
      className={`icon-svg icon-${name} ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="currentColor"
      aria-hidden="true"
      {...rest}
    >
      {shapes.map(([path, opacity]) => (
        <path key={path} d={path} opacity={opacity} />
      ))}
    </svg>
  );
}
