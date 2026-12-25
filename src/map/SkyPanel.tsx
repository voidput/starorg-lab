// The Daylight and Weather boxes of the surface view: what the switches draw on the globe, in numbers.
// How it is worked out, and what the files do not give: sky.ts.
import { fmtClock, fmtHours, localHour, nextSun, sunHeight, windAt, type Sun, type Weather } from "./sky.ts";
import { Button } from "../ui/Button.tsx";

const fmtDeg = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(0)}° ${v >= 0 ? pos : neg}`;
const Row = ({ k, children }: { k: string; children: React.ReactNode }) => (
  <div className="flex items-baseline justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="m-0 text-right font-mono text-fg tabular-nums">{children}</dd></div>
);
const Title = ({ children }: { children: React.ReactNode }) => <h3 className="m-0 font-orbitron text-xs font-bold uppercase tracking-wider">{children}</h3>;

/** a spot the boxes give times and wind for */
export interface Spot { name: string; lat: number; lon: number }

export function DaylightBox({ body, rot, sun, own, ahead, onAhead, at, spot }: {
  body: string;
  /** real hours per turn */
  rot?: number;
  sun?: Sun;
  /** the turn comes from the player's own reading, not from the clock */
  own: boolean;
  /** hours ahead of now that are shown */
  ahead: number; onAhead: (h: number) => void;
  /** the moment shown, ms */
  at: number;
  spot?: Spot;
}) {
  if (!sun || !rot) {
    return (
      <section aria-label="Daylight" className="flex flex-col gap-1.5">
        <Title>Daylight</Title>
        <p className="m-0 text-xs text-muted">{rot ? `Not known for ${body}: how far it has turned right now has not been measured. Setting your position at a known place there fixes it.` : `${body} does not turn, or the game files give no turn for it.`}</p>
      </section>
    );
  }
  const up = spot ? sunHeight(sun, spot.lat, spot.lon) : 0, next = spot && nextSun(sun, spot.lat, spot.lon, rot);
  return (
    <section aria-label="Daylight" className="flex flex-col gap-1.5">
      <Title>Daylight</Title>
      <label className="flex flex-col gap-1 text-xs">
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-fg">{ahead ? `In ${fmtHours(ahead)}` : "Now"} <span className="text-muted">({new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} your time)</span></span>
          {ahead > 0 && <Button size="xs" variant="ghost" onClick={() => onAhead(0)}>Now</Button>}
        </span>
        <input type="range" min={0} max={rot} step={rot / 240} value={Math.min(ahead, rot)} onChange={(e) => onAhead(Number(e.target.value))} aria-label={`Hours ahead, up to one day of ${body}`} aria-valuetext={ahead ? `In ${fmtHours(ahead)}` : "Now"} className="w-full accent-accent-400" />
      </label>
      <dl className="m-0 flex flex-col gap-0.5 text-xs">
        <Row k="One day">{fmtHours(rot)} real time</Row>
        <Row k="Sun overhead at">{fmtDeg(sun.lat, "N", "S")}, {fmtDeg(sun.lon, "E", "W")}</Row>
        {spot && <Row k={`Local time, ${spot.name}`}>{fmtClock(localHour(sun, spot.lon))} {up > 0 ? "day" : "night"}</Row>}
        {next && (up > 0 ? <Row k="Sunset in">{fmtHours(next.set)}</Row> : <Row k="Sunrise in">{fmtHours(next.rise)}</Row>)}
        {next && (up > 0 ? <Row k="Next sunrise in">{fmtHours(next.rise)}</Row> : <Row k="Next sunset in">{fmtHours(next.set)}</Row>)}
      </dl>
      {!spot && <p className="m-0 text-xs text-muted">Pick a place for its local time, sunrise and sunset.</p>}
      <p className="m-0 text-xs text-muted">{own ? "From the turn you set with your position." : "Calculated from the turn rate in the game files and a fitted clock."} Level horizon; mountains and height shift it by minutes.</p>
    </section>
  );
}

const C = (k: number) => `${Math.round(k - 273.15)} °C`;

export function WeatherBox({ body, wx, clouds, spot }: { body: string; wx?: Weather; clouds: boolean; spot?: Spot }) {
  const wind = wx && spot ? windAt(wx, spot.lat) : undefined;
  const falls = [wx?.rain && "rain", wx?.snow && "snow"].filter(Boolean).join(" and ");
  return (
    <section aria-label="Weather" className="flex flex-col gap-1.5">
      <Title>Weather settings</Title>
      {wx ? (
        <>
          <dl className="m-0 flex flex-col gap-0.5 text-xs">
            {wx.T !== undefined && <Row k="Temperature, mean">{C(wx.T)}</Row>}
            {!!wx.dT && <Row k="Temperature range setting">{Math.round(wx.dT)} °C</Row>}
            {wx.hum !== undefined && <Row k="Humidity, mean">{Math.round(wx.hum * 100)}%</Row>}
            {wx.wind !== undefined && <Row k="Top wind speed">{Math.round(wx.wind)} m/s</Row>}
            {wind && <Row k={`Wind at ${spot!.name}'s latitude`}>{Math.round(wind.mean)} m/s, up to {Math.round(wind.max)}</Row>}
            <Row k="Clouds">{clouds ? (wx.drift ? "yes, drifting" : "yes") : "none"}</Row>
            <Row k="Can fall">{falls || "nothing"}</Row>
          </dl>
          <p className="m-0 text-xs text-muted">Not a forecast. The game moves clouds and wind on its own timer, which the files do not hold: {clouds ? "the clouds drawn are the pattern it starts from, not where they are now." : "only the settings are known."}</p>
        </>
      ) : <p className="m-0 text-xs text-muted">No weather settings for {body} in the game files.</p>}
    </section>
  );
}
