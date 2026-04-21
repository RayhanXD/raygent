"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

export type HexagonBackgroundProps = React.ComponentProps<"div"> & {
  hexagonProps?: React.ComponentProps<"div">;
  /** Hex width in px; keep above ~50 */
  hexagonSize?: number;
  hexagonMargin?: number;
};

/**
 * Interactive hexagon grid background — adapted from
 * [Animate UI Hexagon Background](https://animate-ui.com/docs/components/backgrounds/hexagon)
 * (registry parity: sizing math + clip-path; Raygent zinc palette; scoped CSS vars).
 */
function HexagonBackground({
  className,
  children,
  hexagonProps,
  hexagonSize = 75,
  hexagonMargin = 3,
  style,
  ...props
}: HexagonBackgroundProps) {
  const hexagonWidth = hexagonSize;
  const hexagonHeight = hexagonSize * 1.1;
  const rowSpacing = hexagonSize * 0.8;
  const baseMarginTop = -36 - 0.275 * (hexagonSize - 100);
  const computedMarginTop = baseMarginTop + hexagonMargin;
  const oddRowMarginLeft = -(hexagonSize / 2);
  const evenRowMarginLeft = hexagonMargin / 2;

  const [gridDimensions, setGridDimensions] = React.useState({
    rows: 0,
    columns: 0,
  });

  const updateGridDimensions = React.useCallback(() => {
    const rows = Math.ceil(window.innerHeight / rowSpacing);
    const columns = Math.ceil(window.innerWidth / hexagonWidth) + 1;
    setGridDimensions({ rows, columns });
  }, [rowSpacing, hexagonWidth]);

  React.useLayoutEffect(() => {
    updateGridDimensions();
    window.addEventListener("resize", updateGridDimensions);
    return () => window.removeEventListener("resize", updateGridDimensions);
  }, [updateGridDimensions]);

  const rootStyle = React.useMemo(
    () =>
      ({
        ...style,
        // Scoped to this subtree (Animate UI used :root; that leaked globally)
        ["--hexagon-margin" as string]: `${hexagonMargin}px`,
      }) as React.CSSProperties,
    [hexagonMargin, style]
  );

  return (
    <div
      data-slot="hexagon-background"
      className={cn("relative overflow-hidden bg-[#09090b]", className)}
      style={rootStyle}
      {...props}
    >
      <div className="pointer-events-auto absolute top-0 left-0 size-full overflow-hidden">
        {Array.from({ length: gridDimensions.rows }).map((_, rowIndex) => (
          <div
            key={`row-${rowIndex}`}
            style={{
              marginTop: computedMarginTop,
              marginLeft:
                ((rowIndex + 1) % 2 === 0
                  ? evenRowMarginLeft
                  : oddRowMarginLeft) - 10,
            }}
            className="inline-flex"
          >
            {Array.from({ length: gridDimensions.columns }).map(
              (_, colIndex) => (
                <div
                  key={`hexagon-${rowIndex}-${colIndex}`}
                  {...hexagonProps}
                  style={{
                    width: hexagonWidth,
                    height: hexagonHeight,
                    marginLeft: hexagonMargin,
                    ...hexagonProps?.style,
                  }}
                  className={cn(
                    "relative",
                    "[clip-path:polygon(50%_0%,_100%_25%,_100%_75%,_50%_100%,_0%_75%,_0%_25%)]",
                    /* Idle: outer ring + inner face differ slightly so every cell reads as a hex */
                    "before:absolute before:left-0 before:top-0 before:h-full before:w-full before:bg-[#0f1014] before:transition-colors before:duration-500 before:ease-out before:content-['']",
                    "after:absolute after:inset-[var(--hexagon-margin)] after:bg-[#09090b] after:[clip-path:polygon(50%_0%,_100%_25%,_100%_75%,_50%_100%,_0%_75%,_0%_25%)] after:transition-colors after:duration-500 after:ease-out after:content-['']",
                    /* Hover: only this cell lifts; neighbors stay at idle */
                    "hover:before:bg-[#1e1914] hover:before:duration-150",
                    "hover:after:bg-[#2e2518] hover:after:duration-150",
                    "motion-reduce:before:transition-none motion-reduce:after:transition-none",
                    "motion-reduce:hover:before:bg-[#0f1014] motion-reduce:hover:after:bg-[#09090b]",
                    hexagonProps?.className
                  )}
                />
              )
            )}
          </div>
        ))}
      </div>
      {children}
    </div>
  );
}

export { HexagonBackground };
