import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Empty } from './ui';

// Categorical slots validated for colour-vision safety against the panel surface (#111a33).
const SERIES = ['#3987e5', '#199e70'];
const axis = { stroke: '#47527a', tick: { fill: '#9aa6c9', fontSize: 12 }, tickLine: false };
const tooltip = {
  contentStyle: { background: '#0d142b', border: '1px solid rgba(148,163,255,.25)', borderRadius: 12, fontSize: 13 },
  labelStyle: { color: '#eef1ff' }, itemStyle: { color: '#eef1ff' }, cursor: { fill: 'rgba(148,163,255,.08)', stroke: 'none' },
};
const legend = <Legend itemSorter={null} iconType="circle" iconSize={8} formatter={(v) => <span style={{ color: '#c5cdea', fontSize: 12 }}>{v}</span>} />;
export interface Series { key: string; label: string }

export function Bars({ data, x, series, horizontal, height = 260 }: { data: any[]; x: string; series: Series[]; horizontal?: boolean; height?: number }) {
  if (!data.some((d) => series.some((s) => d[s.key] > 0))) return <Empty text="No data to chart yet" />;
  return (
    <ResponsiveContainer width="100%" height={horizontal ? Math.max(height, data.length * 34 + 30) : height}>
      <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} barGap={2} margin={{ top: 4, right: 8, left: horizontal ? 0 : -18, bottom: 0 }}>
        <CartesianGrid stroke="rgba(148,163,255,.1)" horizontal={!horizontal} vertical={!!horizontal} />
        {horizontal ? <><XAxis type="number" allowDecimals={false} {...axis} /><YAxis type="category" dataKey={x} width={104} interval={0} {...axis} /></>
          : <><XAxis dataKey={x} {...axis} /><YAxis allowDecimals={false} {...axis} /></>}
        <Tooltip {...tooltip} />
        {series.length > 1 && legend}
        {series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.label} fill={SERIES[i]} maxBarSize={22} radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]} />)}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function Trend({ data, x, series, height = 260 }: { data: any[]; x: string; series: Series[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid stroke="rgba(148,163,255,.1)" vertical={false} />
        <XAxis dataKey={x} {...axis} /><YAxis allowDecimals={false} {...axis} />
        <Tooltip {...tooltip} />{legend}
        {series.map((s, i) => <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={SERIES[i]} strokeWidth={2} fill={SERIES[i]} fillOpacity={0.14} activeDot={{ r: 5 }} />)}
      </AreaChart>
    </ResponsiveContainer>
  );
}
