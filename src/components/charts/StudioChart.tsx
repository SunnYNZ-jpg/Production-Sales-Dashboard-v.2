import React, { useCallback, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ImageDown, Loader2, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type {
  ChartId,
  ChartStyleConfig,
  ChartTypeOption,
  DataLabelPosition,
} from '../../shared/types.ts';
import { DEFAULT_CHART_CONFIGS, formatCompactNumber, formatNumber } from '../../shared/types.ts';
import { downloadChartAsPng } from '../../lib/exportUtils.ts';
import { useTheme } from '../../lib/theme.tsx';

export interface SeriesDescriptor {
  key: string;
  label: string;
  defaultColor: string;
  role?: 'bar' | 'line'; // used in composed charts
}

export const CHART_TYPE_LABELS: Record<ChartTypeOption, string> = {
  bar: 'Bar Chart',
  stacked_bar: 'Stacked Bar',
  horizontal_bar: 'Horizontal Bar',
  line: 'Line Chart',
  stepped: 'Stepped Chart',
  area: 'Area Chart',
  stepped_area: 'Stepped Area',
  composed: 'Bar + Line',
  composed_stepped: 'Bar + Stepped',
};

export const DATA_LABEL_POSITION_LABELS: Record<DataLabelPosition, string> = {
  auto: 'Otomatis',
  top: 'Atas',
  bottom: 'Bawah',
  center: 'Tengah',
  insideTop: 'Dalam Atas',
  insideBottom: 'Dalam Bawah',
  left: 'Kiri',
  right: 'Kanan',
};

export function resolveSeriesColor(
  config: ChartStyleConfig,
  series: SeriesDescriptor,
): string {
  return config.seriesColors[series.key] || series.defaultColor;
}

function shouldShowLabelForSeries(
  config: ChartStyleConfig,
  seriesKey: string,
  allSeries: SeriesDescriptor[],
): boolean {
  if (!config.showDataLabels) return false;
  if (!Array.isArray(config.dataLabelSeries)) return true;
  if (config.dataLabelSeries.length === 0) return false;
  const anyMatch = allSeries.some((s) => config.dataLabelSeries.includes(s.key));
  if (!anyMatch) return false;
  return config.dataLabelSeries.includes(seriesKey);
}

function truncateAxisTick(text: string, maxLen = 16): string {
  if (!text) return '';
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

function resolveLabelPosition(
  config: ChartStyleConfig,
  seriesKey: string,
  fallback: Exclude<DataLabelPosition, 'auto'>,
): Exclude<DataLabelPosition, 'auto'> {
  const perSeries = config.dataLabelPositions?.[seriesKey];
  if (perSeries && perSeries !== 'auto') return perSeries;
  const globalPos = config.dataLabelPosition;
  if (globalPos && globalPos !== 'auto') return globalPos;
  return fallback;
}

function resolveLabelOffset(config: ChartStyleConfig, seriesKey: string): number {
  const per = config.dataLabelOffsets?.[seriesKey];
  if (typeof per === 'number' && Number.isFinite(per)) return per;
  const glob = config.dataLabelOffset;
  return typeof glob === 'number' && Number.isFinite(glob) ? glob : 0;
}

function isValidHex(hex?: string): hex is string {
  return Boolean(hex && /^#[0-9a-fA-F]{6}$/.test(hex));
}

function isDarkColorHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.5;
}

interface LabelContentProps {
  x?: number | string;
  y?: number | string;
  width?: number | string;
  height?: number | string;
  value?: unknown;
}

interface CustomLabelProps extends LabelContentProps {
  positionMode: Exclude<DataLabelPosition, 'auto'>;
  yOffset: number;
  fontSize: number;
  fill: string;
  haloColor: string;
  formatter: (v: unknown) => string;
  isPoint?: boolean;
}

const PositionedLabel = React.memo(function PositionedLabel({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  value,
  positionMode,
  yOffset,
  fontSize,
  fill,
  haloColor,
  formatter,
  isPoint = false,
}: CustomLabelProps) {
  const text = formatter(value);
  if (!text) return null;

  const nx = Number(x);
  const ny = Number(y);
  const nw = Number(width);
  const nh = Number(height);

  let cx = nx + (isPoint ? 0 : nw / 2);
  let cy = ny;
  let anchor: 'start' | 'middle' | 'end' = 'middle';
  let dominant: 'auto' | 'central' | 'hanging' | 'text-after-edge' = 'auto';

  if (isPoint) {
    cx = nx;
    switch (positionMode) {
      case 'top':
        cy = ny - 9;
        dominant = 'text-after-edge';
        break;
      case 'bottom':
        cy = ny + 11;
        dominant = 'hanging';
        break;
      case 'center':
        cy = ny;
        dominant = 'central';
        break;
      case 'insideTop':
        cy = ny + 6;
        dominant = 'hanging';
        break;
      case 'insideBottom':
        cy = ny - 6;
        dominant = 'text-after-edge';
        break;
      case 'left':
        cx = nx - 8;
        cy = ny;
        anchor = 'end';
        dominant = 'central';
        break;
      case 'right':
        cx = nx + 8;
        cy = ny;
        anchor = 'start';
        dominant = 'central';
        break;
    }
  } else {
    switch (positionMode) {
      case 'top':
        cx = nx + nw / 2;
        cy = ny - 6;
        dominant = 'text-after-edge';
        break;
      case 'bottom':
        cx = nx + nw / 2;
        cy = ny + nh + 6;
        dominant = 'hanging';
        break;
      case 'center':
        cx = nx + nw / 2;
        cy = ny + nh / 2;
        dominant = 'central';
        break;
      case 'insideTop':
        cx = nx + nw / 2;
        cy = ny + Math.min(12, Math.max(6, nh / 2));
        dominant = 'central';
        break;
      case 'insideBottom':
        cx = nx + nw / 2;
        cy = ny + nh - Math.min(10, Math.max(5, nh / 2));
        dominant = 'central';
        break;
      case 'left':
        cx = nx - 6;
        cy = ny + nh / 2;
        anchor = 'end';
        dominant = 'central';
        break;
      case 'right':
        cx = nx + nw + 6;
        cy = ny + nh / 2;
        anchor = 'start';
        dominant = 'central';
        break;
    }
  }

  // Apply user offset: for horizontal left/right, nudge X; otherwise nudge Y
  if (positionMode === 'left' || positionMode === 'right') {
    cx += yOffset;
  } else {
    cy += yOffset;
  }

  return (
    <text
      x={cx}
      y={cy}
      fill={fill}
      fontSize={fontSize}
      fontWeight={600}
      textAnchor={anchor}
      dominantBaseline={dominant}
      paintOrder="stroke"
      stroke={haloColor}
      strokeWidth={3}
      strokeLinejoin="round"
      pointerEvents="none"
    >
      {text}
    </text>
  );
});

const HORIZONTAL_MARGIN = { left: 10, right: 36, top: 8, bottom: 8 };
const BAR_MARGIN_WITH_LABELS = { top: 24, right: 16, left: 0, bottom: 4 };
const BAR_MARGIN_COMPACT = { top: 8, right: 16, left: 0, bottom: 4 };
const LINE_MARGIN_WITH_LABELS = { top: 24, right: 20, left: 0, bottom: 4 };
const LINE_MARGIN_COMPACT = { top: 8, right: 20, left: 0, bottom: 4 };
const ACTIVE_DOT_PROPS = { r: 5 };
const DOT_VISIBLE_PROPS = { r: 3.5 };
const formatHorizontalYTick = (v: unknown) => truncateAxisTick(String(v ?? ''), 20);
const formatXTickAngled = (v: unknown) => truncateAxisTick(String(v ?? ''), 18);
const formatXTickFlat = (v: unknown) => truncateAxisTick(String(v ?? ''), 14);
const RADIUS_NONE: [number, number, number, number] = [0, 0, 0, 0];

export const StudioChart = React.memo(function StudioChart({
  data,
  xKey,
  series,
  config,
  height = 290,
  yUnit = '',
  barCellColors,
  valueFormatter,
  composeStackBars = false,
}: {
  data: Array<Record<string, unknown>>;
  xKey: string;
  series: SeriesDescriptor[];
  config: ChartStyleConfig;
  height?: number;
  yUnit?: string;
  barCellColors?: string[];
  valueFormatter?: (val: number) => string;
  composeStackBars?: boolean;
}) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const gridColor = isDark ? '#1e293b' : '#e2e8f0';
  const axisColor = isDark ? '#94a3b8' : '#64748b';
  const labelColor = isDark ? '#e2e8f0' : '#1e293b';
  const haloDark = '#111827';
  const haloLight = '#ffffff';
  const legendColor = isDark ? '#cbd5e1' : '#334155';
  const labelFontSize = config.dataLabelFontSize ?? 10;

  const tooltipStyle = useMemo<React.CSSProperties>(
    () => ({
      backgroundColor: isDark ? '#0f172a' : '#ffffff',
      border: isDark ? '1px solid #334155' : '1px solid #cbd5e1',
      borderRadius: '6px',
      fontSize: '12px',
      color: isDark ? '#f1f5f9' : '#0f172a',
      boxShadow: isDark ? 'none' : '0 4px 12px rgba(15, 23, 42, 0.08)',
    }),
    [isDark],
  );

  const formatY = useCallback(
    (val: unknown) => {
      const n = Number(val ?? 0);
      if (yUnit === '%') return `${n}%`;
      return config.yAxisFormat === 'compact' ? formatCompactNumber(n) : formatNumber(n);
    },
    [yUnit, config.yAxisFormat],
  );

  const formatTip = useCallback(
    (val: unknown, name: unknown): [string, string] => {
      const n = Number(val ?? 0);
      const label = String(name ?? '');
      if (valueFormatter) return [valueFormatter(n), label];
      if (yUnit === '%') return [`${n.toFixed(1)}%`, label];
      return [formatNumber(n), label];
    },
    [valueFormatter, yUnit],
  );

  const isStepped =
    config.chartType === 'stepped' ||
    config.chartType === 'stepped_area' ||
    config.chartType === 'composed_stepped';
  const curveType = isStepped ? 'stepAfter' : 'monotone';
  const dotProps = config.showDots ? DOT_VISIBLE_PROPS : false;
  const legendVertAlign = config.legendPosition === 'top' ? 'top' : 'bottom';

  const xTickProps = useMemo(
    () =>
      config.axisAngle === -35
        ? {
            angle: -35,
            textAnchor: 'end' as const,
            height: 70,
            interval: 0,
            tickFormatter: formatXTickAngled,
          }
        : {
            angle: 0,
            textAnchor: 'middle' as const,
            tickFormatter: formatXTickFlat,
          },
    [config.axisAngle],
  );

  const labelFmt = useCallback(
    (v: unknown) => {
      const n = Number(v ?? 0);
      if (n === 0) return '';
      return yUnit === '%' ? `${n.toFixed(0)}%` : formatCompactNumber(n);
    },
    [yUnit],
  );

  const legendWrapperStyle = useMemo<React.CSSProperties>(
    () => ({
      fontSize: '12px',
      color: legendColor,
      paddingTop: legendVertAlign === 'bottom' ? '8px' : 0,
      paddingBottom: legendVertAlign === 'top' ? '10px' : 0,
    }),
    [legendColor, legendVertAlign],
  );

  // Build stable per-series LabelList render functions so Recharts never remounts labels across renders
  const labelRenderers = useMemo(() => {
    const map = new Map<string, (props: LabelContentProps) => React.ReactElement | null>();
    if (!config.showDataLabels) return map;

    const chartType = config.chartType;
    const barLikeSeries = series.filter((s) => (s.role ?? 'bar') === 'bar');
    const lineLikeSeries = series.filter((s) => s.role === 'line');
    const effBars = barLikeSeries.length > 0 ? barLikeSeries : series.slice(0, 1);
    const effLines =
      lineLikeSeries.length > 0 ? lineLikeSeries : barLikeSeries.length > 0 ? [] : series.slice(1);

    const register = (
      s: SeriesDescriptor,
      defaultPos: Exclude<DataLabelPosition, 'auto'>,
      isPoint: boolean,
    ) => {
      if (!shouldShowLabelForSeries(config, s.key, series)) return;
      const seriesFill = resolveSeriesColor(config, s);
      const pos = resolveLabelPosition(config, s.key, defaultPos);
      const off = resolveLabelOffset(config, s.key);
      const isInsideBar =
        !isPoint && (pos === 'center' || pos === 'insideTop' || pos === 'insideBottom');
      const perSeriesColor = config.dataLabelColors?.[s.key];
      const customFill = isValidHex(perSeriesColor)
        ? perSeriesColor
        : isValidHex(config.dataLabelColor)
          ? config.dataLabelColor
          : '';
      const textFill = customFill || (isInsideBar ? '#ffffff' : labelColor);
      const haloColor = customFill
        ? isDarkColorHex(customFill)
          ? haloLight
          : haloDark
        : isInsideBar
          ? seriesFill || (isDark ? haloDark : haloLight)
          : isDark
            ? haloDark
            : haloLight;

      map.set(s.key, (props: LabelContentProps) => (
        <PositionedLabel
          x={props.x}
          y={props.y}
          width={props.width}
          height={props.height}
          value={props.value}
          positionMode={pos}
          yOffset={off}
          fontSize={labelFontSize}
          fill={textFill}
          haloColor={haloColor}
          formatter={labelFmt}
          isPoint={isPoint}
        />
      ));
    };

    if (chartType === 'horizontal_bar') {
      series.forEach((s) => register(s, 'right', false));
    } else if (chartType === 'stacked_bar') {
      series.forEach((s, idx) => register(s, idx === series.length - 1 ? 'top' : 'center', false));
    } else if (chartType === 'bar') {
      series.forEach((s) => register(s, 'top', false));
    } else if (
      chartType === 'line' ||
      chartType === 'stepped' ||
      chartType === 'area' ||
      chartType === 'stepped_area'
    ) {
      series.forEach((s, idx) => register(s, idx % 2 === 0 ? 'top' : 'bottom', true));
    } else {
      effBars.forEach((s) => register(s, composeStackBars ? 'center' : 'insideTop', false));
      effLines.forEach((s) => register(s, 'top', true));
    }

    return map;
  }, [config, series, composeStackBars, isDark, labelColor, labelFontSize, labelFmt]);

  const renderLabelList = (seriesKey: string) => {
    const contentFn = labelRenderers.get(seriesKey);
    if (!contentFn) return null;
    return <LabelList key={`lbl_${seriesKey}`} dataKey={seriesKey} content={contentFn} />;
  };

  const renderGrid = () =>
    config.showGrid ? <CartesianGrid strokeDasharray="3 3" stroke={gridColor} /> : null;

  const renderLegend = () =>
    config.showLegend ? (
      <Legend verticalAlign={legendVertAlign} wrapperStyle={legendWrapperStyle} />
    ) : null;

  const renderTooltip = () => <Tooltip contentStyle={tooltipStyle} formatter={formatTip} />;

  const barMargin = config.showDataLabels ? BAR_MARGIN_WITH_LABELS : BAR_MARGIN_COMPACT;
  const lineMargin = config.showDataLabels ? LINE_MARGIN_WITH_LABELS : LINE_MARGIN_COMPACT;
  const wrapperStyle = useMemo<React.CSSProperties>(() => ({ height }), [height]);

  // Horizontal Bar
  if (config.chartType === 'horizontal_bar') {
    const barRadius: [number, number, number, number] = [
      0,
      config.barRadius,
      config.barRadius,
      0,
    ];
    return (
      <div style={wrapperStyle} className="w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={150}>
          <BarChart data={data} layout="vertical" margin={HORIZONTAL_MARGIN}>
            {renderGrid()}
            <XAxis type="number" stroke={axisColor} fontSize={11} tickFormatter={formatY} />
            <YAxis
              type="category"
              dataKey={xKey}
              width={136}
              stroke={axisColor}
              fontSize={11}
              tickFormatter={formatHorizontalYTick}
            />
            {renderTooltip()}
            {renderLegend()}
            {series.map((s) => {
              const color = resolveSeriesColor(config, s);
              return (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  name={s.label}
                  fill={color}
                  radius={barRadius}
                  barSize={series.length === 1 ? 20 : undefined}
                  isAnimationActive={false}
                >
                  {barCellColors &&
                    series.length === 1 &&
                    barCellColors.map((hex, i) => <Cell key={i} fill={hex} />)}
                  {renderLabelList(s.key)}
                </Bar>
              );
            })}
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Stacked Bar
  if (config.chartType === 'stacked_bar') {
    const topRadius: [number, number, number, number] = [
      config.barRadius,
      config.barRadius,
      0,
      0,
    ];
    return (
      <div style={wrapperStyle} className="w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={150}>
          <BarChart data={data} margin={barMargin}>
            {renderGrid()}
            <XAxis dataKey={xKey} stroke={axisColor} fontSize={11} {...xTickProps} />
            <YAxis stroke={axisColor} fontSize={11} tickFormatter={formatY} />
            {renderTooltip()}
            {renderLegend()}
            {series.map((s, idx) => {
              const color = resolveSeriesColor(config, s);
              return (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  name={s.label}
                  stackId="stack"
                  fill={color}
                  radius={idx === series.length - 1 ? topRadius : RADIUS_NONE}
                  maxBarSize={46}
                  isAnimationActive={false}
                >
                  {renderLabelList(s.key)}
                </Bar>
              );
            })}
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Grouped Vertical Bar
  if (config.chartType === 'bar') {
    const topRadius: [number, number, number, number] = [
      config.barRadius,
      config.barRadius,
      0,
      0,
    ];
    return (
      <div style={wrapperStyle} className="w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={150}>
          <BarChart data={data} margin={barMargin}>
            {renderGrid()}
            <XAxis dataKey={xKey} stroke={axisColor} fontSize={11} {...xTickProps} />
            <YAxis stroke={axisColor} fontSize={11} tickFormatter={formatY} />
            {renderTooltip()}
            {renderLegend()}
            {series.map((s) => {
              const color = resolveSeriesColor(config, s);
              return (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  name={s.label}
                  fill={color}
                  radius={topRadius}
                  maxBarSize={42}
                  isAnimationActive={false}
                >
                  {barCellColors &&
                    series.length === 1 &&
                    barCellColors.map((hex, i) => <Cell key={i} fill={hex} />)}
                  {renderLabelList(s.key)}
                </Bar>
              );
            })}
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Line or Stepped Line
  if (config.chartType === 'line' || config.chartType === 'stepped') {
    return (
      <div style={wrapperStyle} className="w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={150}>
          <LineChart data={data} margin={lineMargin}>
            {renderGrid()}
            <XAxis dataKey={xKey} stroke={axisColor} fontSize={11} {...xTickProps} />
            <YAxis stroke={axisColor} fontSize={11} tickFormatter={formatY} />
            {renderTooltip()}
            {renderLegend()}
            {series.map((s) => (
              <Line
                key={s.key}
                type={curveType}
                dataKey={s.key}
                name={s.label}
                stroke={resolveSeriesColor(config, s)}
                strokeWidth={config.strokeWidth}
                dot={dotProps}
                activeDot={ACTIVE_DOT_PROPS}
                isAnimationActive={false}
              >
                {renderLabelList(s.key)}
              </Line>
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Area or Stepped Area
  if (config.chartType === 'area' || config.chartType === 'stepped_area') {
    return (
      <div style={wrapperStyle} className="w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={150}>
          <AreaChart data={data} margin={lineMargin}>
            {renderGrid()}
            <XAxis dataKey={xKey} stroke={axisColor} fontSize={11} {...xTickProps} />
            <YAxis stroke={axisColor} fontSize={11} tickFormatter={formatY} />
            {renderTooltip()}
            {renderLegend()}
            {series.map((s) => {
              const c = resolveSeriesColor(config, s);
              return (
                <Area
                  key={s.key}
                  type={curveType}
                  dataKey={s.key}
                  name={s.label}
                  stroke={c}
                  fill={c}
                  fillOpacity={config.fillOpacity}
                  strokeWidth={config.strokeWidth}
                  dot={dotProps}
                  isAnimationActive={false}
                >
                  {renderLabelList(s.key)}
                </Area>
              );
            })}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Composed (Bar + Line or Bar + Stepped Line)
  const barSeries = series.filter((s) => (s.role ?? 'bar') === 'bar');
  const lineSeries = series.filter((s) => s.role === 'line');
  const effectiveBarSeries = barSeries.length > 0 ? barSeries : series.slice(0, 1);
  const effectiveLineSeries =
    lineSeries.length > 0 ? lineSeries : barSeries.length > 0 ? [] : series.slice(1);
  const topRadius: [number, number, number, number] = [
    config.barRadius,
    config.barRadius,
    0,
    0,
  ];

  return (
    <div style={wrapperStyle} className="w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={150}>
        <ComposedChart data={data} margin={lineMargin}>
          {renderGrid()}
          <XAxis dataKey={xKey} stroke={axisColor} fontSize={11} {...xTickProps} />
          <YAxis stroke={axisColor} fontSize={11} tickFormatter={formatY} />
          {renderTooltip()}
          {renderLegend()}
          {effectiveBarSeries.map((s, idx) => {
            const color = resolveSeriesColor(config, s);
            return (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stackId={composeStackBars ? 'composedStack' : undefined}
                fill={color}
                radius={
                  composeStackBars && idx < effectiveBarSeries.length - 1
                    ? RADIUS_NONE
                    : topRadius
                }
                maxBarSize={42}
                isAnimationActive={false}
              >
                {renderLabelList(s.key)}
              </Bar>
            );
          })}
          {effectiveLineSeries.map((s) => (
            <Line
              key={s.key}
              type={curveType}
              dataKey={s.key}
              name={s.label}
              stroke={resolveSeriesColor(config, s)}
              strokeWidth={config.strokeWidth}
              dot={dotProps}
              activeDot={ACTIVE_DOT_PROPS}
              isAnimationActive={false}
            >
              {renderLabelList(s.key)}
            </Line>
          ))}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
});

export function DownloadChartButton({
  targetRef,
  title,
  filename,
  onDone,
}: {
  targetRef: React.RefObject<HTMLDivElement | null>;
  title: string;
  filename: string;
  onDone?: (ok: boolean) => void;
}) {
  const { resolvedTheme } = useTheme();
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const ok = await downloadChartAsPng(
        targetRef.current,
        title,
        filename,
        resolvedTheme === 'dark',
      );
      onDone?.(ok);
    } catch (err) {
      console.error('Chart PNG export failed:', err);
      onDone?.(false);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={downloading}
      className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border-subtle bg-canvas px-2 text-[11px] font-medium text-ink-secondary hover:border-sky-500/50 hover:text-sky-600 dark:hover:text-sky-300 disabled:opacity-50 whitespace-nowrap shrink-0"
      title="Unduh grafik sebagai gambar PNG"
    >
      {downloading ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : (
        <ImageDown className="h-3 w-3" />
      )}
      <span className="hidden sm:inline">PNG</span>
    </button>
  );
}

export function CustomizeChartButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border-subtle bg-canvas px-2.5 text-[11px] font-medium text-ink-secondary hover:border-sky-500/50 hover:text-sky-600 dark:hover:text-sky-300 whitespace-nowrap shrink-0"
      title="Kostumisasi grafik (Power BI / Looker Studio)"
    >
      <SlidersHorizontal className="h-3 w-3" />
      Customize
    </button>
  );
}

export interface StudioDrawerTarget {
  chartId: ChartId;
  title: string;
  series: SeriesDescriptor[];
  allowedTypes: ChartTypeOption[];
}

export function ChartStyleDrawer({
  target,
  config,
  isAdmin,
  saving,
  onChange,
  onReset,
  onSaveGlobal,
  onClose,
}: {
  target: StudioDrawerTarget | null;
  config: ChartStyleConfig | null;
  isAdmin: boolean;
  saving: boolean;
  onChange: (next: ChartStyleConfig) => void;
  onReset: () => void;
  onSaveGlobal: () => void;
  onClose: () => void;
}) {
  if (!target || !config) return null;

  const updateSeriesColor = (key: string, hex: string) => {
    onChange({
      ...config,
      seriesColors: {
        ...config.seriesColors,
        [key]: hex,
      },
    });
  };

  const selectedLabelSeries = Array.isArray(config.dataLabelSeries)
    ? config.dataLabelSeries
    : [];

  const toggleLabelSeries = (key: string) => {
    const exists = selectedLabelSeries.includes(key);
    const next = exists
      ? selectedLabelSeries.filter((k) => k !== key)
      : [...selectedLabelSeries, key];
    onChange({
      ...config,
      dataLabelSeries: next,
    });
  };

  const updateSeriesLabelPos = (key: string, pos: DataLabelPosition) => {
    onChange({
      ...config,
      dataLabelPositions: {
        ...(config.dataLabelPositions ?? {}),
        [key]: pos,
      },
    });
  };

  const updateSeriesLabelOffset = (key: string, offset: number) => {
    onChange({
      ...config,
      dataLabelOffsets: {
        ...(config.dataLabelOffsets ?? {}),
        [key]: offset,
      },
    });
  };

  const updateSeriesLabelColor = (key: string, hex: string) => {
    const nextColors = { ...(config.dataLabelColors ?? {}) };
    if (!hex) {
      delete nextColors[key];
    } else {
      nextColors[key] = hex;
    }
    onChange({
      ...config,
      dataLabelColors: nextColors,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45">
      <div className="flex h-full w-full max-w-sm flex-col border-l border-border-strong bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-sky-600 dark:text-sky-400">Chart Studio</p>
            <h3 className="truncate font-display text-sm font-semibold text-ink-primary">
              {target.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1.5 text-ink-secondary hover:bg-surface-hover hover:text-ink-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Controls */}
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-4 text-xs">
          {/* Custom Title & Optional Subtitle */}
          <div className="space-y-3">
            <div>
              <label className="mb-1.5 block font-medium text-ink-primary">Judul Grafik</label>
              <input
                type="text"
                value={config.customTitle ?? ''}
                placeholder={target.title}
                onChange={(e) => onChange({ ...config, customTitle: e.target.value })}
                className="h-8 w-full rounded border border-border-subtle bg-canvas px-2.5 text-xs text-ink-primary focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block font-medium text-ink-primary">
                Subjudul Grafik <span className="font-normal text-ink-muted">(Opsional)</span>
              </label>
              <input
                type="text"
                value={config.customSubtitle ?? ''}
                placeholder="Kosongkan jika tidak ingin ditampilkan"
                onChange={(e) => onChange({ ...config, customSubtitle: e.target.value })}
                className="h-8 w-full rounded border border-border-subtle bg-canvas px-2.5 text-xs text-ink-primary focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Chart Type */}
          <div>
            <p className="mb-2 font-medium text-ink-primary">Tipe Chart</p>
            <div className="grid grid-cols-2 gap-1.5">
              {target.allowedTypes.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onChange({ ...config, chartType: opt })}
                  className={`rounded-md border px-2.5 py-2 text-left text-[11px] font-medium transition-colors ${
                    config.chartType === opt
                      ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                      : 'border-border-subtle bg-canvas text-ink-secondary hover:border-border-strong hover:text-ink-primary'
                  }`}
                >
                  {CHART_TYPE_LABELS[opt]}
                </button>
              ))}
            </div>
          </div>

          {/* Series Colors */}
          <div>
            <p className="mb-2 font-medium text-ink-primary">Warna Seri (Khusus Grafik Ini)</p>
            <p className="mb-2.5 text-[11px] text-ink-muted">
              Hanya mengubah warna seri pada grafik ini tanpa memengaruhi tema antarmuka.
            </p>
            <div className="space-y-2">
              {target.series.map((s) => {
                const currentColor = resolveSeriesColor(config, s);
                return (
                  <div
                    key={s.key}
                    className="flex items-center justify-between gap-2 rounded border border-border-subtle bg-canvas px-2.5 py-1.5"
                  >
                    <span className="truncate text-ink-primary">{s.label}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="text"
                        value={currentColor}
                        onChange={(e) => updateSeriesColor(s.key, e.target.value)}
                        className="h-6 w-16 rounded border border-border-subtle bg-surface px-1 font-mono text-[10px] text-ink-secondary focus:border-sky-500 focus:outline-none"
                      />
                      <input
                        type="color"
                        value={/^#[0-9a-fA-F]{6}$/.test(currentColor) ? currentColor : s.defaultColor}
                        onChange={(e) => updateSeriesColor(s.key, e.target.value)}
                        className="h-6 w-7 cursor-pointer rounded border border-border-strong bg-transparent p-0"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Visual Geometry */}
          <div className="space-y-3 border-t border-border-subtle pt-4">
            <p className="font-medium text-ink-primary">Gaya Visual</p>

            <div>
              <div className="mb-1 flex justify-between text-[11px] text-ink-secondary">
                <span>Ketebalan Garis</span>
                <span className="font-mono">{config.strokeWidth}px</span>
              </div>
              <input
                type="range"
                min={1}
                max={5}
                step={0.5}
                value={config.strokeWidth}
                onChange={(e) => onChange({ ...config, strokeWidth: Number(e.target.value) })}
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[11px] text-ink-secondary">
                <span>Sudut Bar (Radius)</span>
                <span className="font-mono">{config.barRadius}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                step={1}
                value={config.barRadius}
                onChange={(e) => onChange({ ...config, barRadius: Number(e.target.value) })}
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[11px] text-ink-secondary">
                <span>Opasitas Area</span>
                <span className="font-mono">{Math.round(config.fillOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.05}
                max={0.85}
                step={0.05}
                value={config.fillOpacity}
                onChange={(e) => onChange({ ...config, fillOpacity: Number(e.target.value) })}
                className="w-full accent-sky-500"
              />
            </div>
          </div>

          {/* Axes, Legend & Labels */}
          <div className="space-y-2.5 border-t border-border-subtle pt-4">
            <p className="font-medium text-ink-primary">Sumbu, Legenda &amp; Label</p>

            <label className="flex items-center justify-between text-ink-secondary">
              <span>Tampilkan Grid</span>
              <input
                type="checkbox"
                checked={config.showGrid}
                onChange={(e) => onChange({ ...config, showGrid: e.target.checked })}
                className="accent-sky-500"
              />
            </label>
            <label className="flex items-center justify-between text-ink-secondary">
              <span>Tampilkan Legenda</span>
              <input
                type="checkbox"
                checked={config.showLegend}
                onChange={(e) => onChange({ ...config, showLegend: e.target.checked })}
                className="accent-sky-500"
              />
            </label>
            <label className="flex items-center justify-between text-ink-secondary">
              <span>Label Data (Angka)</span>
              <input
                type="checkbox"
                checked={config.showDataLabels}
                onChange={(e) => {
                  const checked = e.target.checked;
                  const nextSeries =
                    checked && selectedLabelSeries.length === 0
                      ? target.series.map((s) => s.key)
                      : selectedLabelSeries;
                  onChange({
                    ...config,
                    showDataLabels: checked,
                    dataLabelSeries: nextSeries,
                  });
                }}
                className="accent-sky-500"
              />
            </label>

            {/* Per-series data label selector + position & offset controls */}
            {config.showDataLabels && (
              <div className="space-y-3 rounded-md border border-border-subtle bg-canvas p-3">
                {/* Global defaults */}
                <div className="space-y-2 border-b border-border-subtle pb-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[10px] font-medium text-ink-secondary">
                        Posisi Default
                      </label>
                      <select
                        value={config.dataLabelPosition ?? 'auto'}
                        onChange={(e) =>
                          onChange({
                            ...config,
                            dataLabelPosition: e.target.value as DataLabelPosition,
                          })
                        }
                        className="h-7 w-full rounded border border-border-subtle bg-surface px-1.5 text-[11px] text-ink-primary"
                      >
                        {(Object.keys(DATA_LABEL_POSITION_LABELS) as DataLabelPosition[]).map(
                          (pos) => (
                            <option key={pos} value={pos}>
                              {DATA_LABEL_POSITION_LABELS[pos]}
                            </option>
                          ),
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-medium text-ink-secondary">
                        Ukuran Font ({config.dataLabelFontSize ?? 10}px)
                      </label>
                      <input
                        type="range"
                        min={8}
                        max={14}
                        step={1}
                        value={config.dataLabelFontSize ?? 10}
                        onChange={(e) =>
                          onChange({ ...config, dataLabelFontSize: Number(e.target.value) })
                        }
                        className="mt-1.5 w-full accent-sky-500"
                      />
                    </div>
                  </div>
                  <div>
                    <div className="mb-0.5 flex justify-between text-[10px] text-ink-secondary">
                      <span>Geser Posisi Default (Offset)</span>
                      <span className="font-mono">
                        {(config.dataLabelOffset ?? 0) > 0
                          ? `+${config.dataLabelOffset}`
                          : config.dataLabelOffset ?? 0}
                        px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-24}
                      max={24}
                      step={2}
                      value={config.dataLabelOffset ?? 0}
                      onChange={(e) =>
                        onChange({ ...config, dataLabelOffset: Number(e.target.value) })
                      }
                      className="w-full accent-sky-500"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="text-[10px] font-medium text-ink-secondary">
                        Warna Label Data (Semua Seri)
                      </label>
                      {config.dataLabelColor && (
                        <button
                          type="button"
                          onClick={() => onChange({ ...config, dataLabelColor: '' })}
                          className="text-[10px] text-sky-600 hover:underline dark:text-sky-400"
                        >
                          Otomatis
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={
                          isValidHex(config.dataLabelColor) ? config.dataLabelColor : '#e2e8f0'
                        }
                        onChange={(e) => onChange({ ...config, dataLabelColor: e.target.value })}
                        className="h-7 w-8 shrink-0 cursor-pointer rounded border border-border-strong bg-transparent p-0"
                      />
                      <input
                        type="text"
                        value={config.dataLabelColor ?? ''}
                        placeholder="Otomatis mengikuti tema"
                        onChange={(e) => onChange({ ...config, dataLabelColor: e.target.value })}
                        className="h-7 w-full rounded border border-border-subtle bg-surface px-2 font-mono text-[10px] text-ink-primary focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Per-series toggle & independent position/offset */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-ink-primary">
                      Seri &amp; Posisi Per Label
                    </span>
                    <div className="flex items-center gap-2 text-[10px]">
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            ...config,
                            dataLabelSeries: target.series.map((s) => s.key),
                          })
                        }
                        className="text-sky-600 hover:underline dark:text-sky-400"
                      >
                        Semua
                      </button>
                      <button
                        type="button"
                        onClick={() => onChange({ ...config, dataLabelSeries: [] })}
                        className="text-ink-muted hover:text-ink-primary"
                      >
                        Kosongkan
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {target.series.map((s) => {
                      const checked = selectedLabelSeries.includes(s.key);
                      const curPos = config.dataLabelPositions?.[s.key] ?? 'auto';
                      const curOff = config.dataLabelOffsets?.[s.key] ?? 0;
                      return (
                        <div
                          key={s.key}
                          className="rounded border border-border-subtle/80 bg-surface p-2"
                        >
                          <label className="flex cursor-pointer items-center justify-between gap-2 text-[11px] text-ink-primary">
                            <span className="flex items-center gap-2 truncate">
                              <span
                                className="inline-block h-2.5 w-2.5 shrink-0 rounded-xs"
                                style={{ backgroundColor: resolveSeriesColor(config, s) }}
                              />
                              <span className="truncate">{s.label}</span>
                            </span>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleLabelSeries(s.key)}
                              className="accent-sky-500"
                            />
                          </label>
                          {checked && (
                            <div className="mt-2 grid grid-cols-12 items-center gap-1.5 border-t border-border-subtle/60 pt-2">
                              <select
                                value={curPos}
                                onChange={(e) =>
                                  updateSeriesLabelPos(s.key, e.target.value as DataLabelPosition)
                                }
                                title="Posisi label seri ini"
                                className="col-span-5 h-7 rounded border border-border-subtle bg-canvas px-1 text-[10px] text-ink-primary"
                              >
                                {(
                                  Object.keys(DATA_LABEL_POSITION_LABELS) as DataLabelPosition[]
                                ).map((pos) => (
                                  <option key={pos} value={pos}>
                                    {DATA_LABEL_POSITION_LABELS[pos]}
                                  </option>
                                ))}
                              </select>
                              <div className="col-span-4 flex items-center gap-1">
                                <input
                                  type="number"
                                  min={-40}
                                  max={40}
                                  step={2}
                                  value={curOff}
                                  onChange={(e) =>
                                    updateSeriesLabelOffset(s.key, Number(e.target.value || 0))
                                  }
                                  title="Geser offset pixel (negatif = ke atas/kiri)"
                                  className="h-7 w-full rounded border border-border-subtle bg-canvas px-1 font-mono text-[10px] text-ink-primary"
                                />
                                <span className="text-[10px] text-ink-muted shrink-0">px</span>
                              </div>
                              <div className="col-span-3 flex items-center justify-end gap-1">
                                <input
                                  type="color"
                                  value={
                                    isValidHex(config.dataLabelColors?.[s.key])
                                      ? config.dataLabelColors[s.key]
                                      : isValidHex(config.dataLabelColor)
                                        ? config.dataLabelColor
                                        : '#e2e8f0'
                                  }
                                  onChange={(e) => updateSeriesLabelColor(s.key, e.target.value)}
                                  title="Warna label seri ini"
                                  className="h-7 w-7 cursor-pointer rounded border border-border-strong bg-transparent p-0"
                                />
                                {config.dataLabelColors?.[s.key] && (
                                  <button
                                    type="button"
                                    onClick={() => updateSeriesLabelColor(s.key, '')}
                                    title="Ikuti warna default"
                                    className="text-ink-muted hover:text-ink-primary"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            <label className="flex items-center justify-between text-ink-secondary">
              <span>Titik Node (Line / Stepped)</span>
              <input
                type="checkbox"
                checked={config.showDots}
                onChange={(e) => onChange({ ...config, showDots: e.target.checked })}
                className="accent-sky-500"
              />
            </label>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <div>
                <label className="mb-1 block text-[11px] text-ink-muted">Posisi Legenda</label>
                <select
                  value={config.legendPosition}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      legendPosition: e.target.value as 'top' | 'bottom',
                    })
                  }
                  className="h-8 w-full rounded border border-border-subtle bg-canvas px-2 text-xs text-ink-primary"
                >
                  <option value="bottom">Bawah</option>
                  <option value="top">Atas</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-ink-muted">Format Sumbu Y</label>
                <select
                  value={config.yAxisFormat}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      yAxisFormat: e.target.value as 'full' | 'compact',
                    })
                  }
                  className="h-8 w-full rounded border border-border-subtle bg-canvas px-2 text-xs text-ink-primary"
                >
                  <option value="full">Angka Penuh</option>
                  <option value="compact">Ringkas (K / M)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-ink-muted">Kemiringan Label X</label>
              <div className="flex gap-1.5">
                {([0, -35] as const).map((ang) => (
                  <button
                    key={ang}
                    type="button"
                    onClick={() => onChange({ ...config, axisAngle: ang })}
                    className={`flex-1 rounded border py-1.5 text-[11px] font-mono ${
                      config.axisAngle === ang
                        ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        : 'border-border-subtle bg-canvas text-ink-secondary'
                    }`}
                  >
                    {ang}°
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-border-subtle px-5 py-3.5">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-subtle px-3 text-xs text-ink-secondary hover:bg-surface-hover hover:text-ink-primary"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          {isAdmin ? (
            <button
              type="button"
              disabled={saving}
              onClick={onSaveGlobal}
              className="h-8 rounded-md bg-sky-600 px-3.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Simpan Global'}
            </button>
          ) : (
            <span className="text-[11px] text-ink-muted">Pratinjau lokal aktif</span>
          )}
        </div>
      </div>
    </div>
  );
}

export function getDefaultChartConfig(chartId: ChartId): ChartStyleConfig {
  return {
    ...DEFAULT_CHART_CONFIGS[chartId],
    seriesColors: { ...DEFAULT_CHART_CONFIGS[chartId].seriesColors },
    dataLabelSeries: [...DEFAULT_CHART_CONFIGS[chartId].dataLabelSeries],
    dataLabelPositions: { ...DEFAULT_CHART_CONFIGS[chartId].dataLabelPositions },
    dataLabelOffsets: { ...DEFAULT_CHART_CONFIGS[chartId].dataLabelOffsets },
    dataLabelColor: '',
    dataLabelColors: { ...DEFAULT_CHART_CONFIGS[chartId].dataLabelColors },
    customSubtitle: '',
  };
}
