"use client";
import { ResponsiveContainer, ComposedChart, Line, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { usd } from "./ui";
export default function PriceChart({ candles, label }: { candles: { t: number; c: number; v: number }[]; label: string }) {
  if (!candles.length) return <div className="dim">No candles returned for this pool.</div>;
  const data = candles.map((k) => ({ t: k.t, price: k.c, volume: k.v }));
  const fmt = (t: number) => new Date(t).toLocaleString("en-GB", { timeZone: "UTC", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  return (
    <div style={{ width: "100%", height: 260 }} data-testid="price-chart" aria-label={label}>
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 8, right: 6, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#172233" vertical={false} />
          <XAxis dataKey="t" tickFormatter={fmt} stroke="#5d6e86" fontSize={11} minTickGap={40} />
          <YAxis yAxisId="p" stroke="#5d6e86" fontSize={11} width={64} tickFormatter={(v) => usd(v)} domain={["auto", "auto"]} />
          <YAxis yAxisId="v" orientation="right" hide />
          <Tooltip contentStyle={{ background: "#0c121c", border: "1px solid #26344a", borderRadius: 8 }} labelFormatter={(t) => fmt(Number(t)) + " UTC"} formatter={(v, n) => [usd(Number(v)), n === "price" ? "close" : "volume"]} />
          <Bar yAxisId="v" dataKey="volume" fill="#1d3a5d" />
          <Line yAxisId="p" dataKey="price" stroke="#8be04e" dot={false} strokeWidth={2} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
