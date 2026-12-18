import Link from "next/link";

export type RadarMarker = { id: string; href: string; code: string; status: string; hot: boolean };

// The glass instrument is decorative; each visible marker is a genuine link
// supplied by Home from its existing role-scoped incident data. No dummy dots.
export default function Radar({ markers = [] }: { markers?: RadarMarker[] }) {
  return (
    <div className="hub-radar">
      <div className="hub-radar-dish" aria-hidden="true">
        <i className="radar-rim" />
        <i className="radar-arc radar-arc-outer" />
        <i className="radar-arc radar-arc-mid" />
        <i className="radar-arc radar-arc-inner" />
        <i className="radar-ticks" />
        <i className="radar-scan" />
      </div>
      {markers.slice(0, 2).map((marker, index) => (
        <Link key={marker.id} href={marker.href} className={`radar-marker radar-marker-${index}${marker.hot ? " hot" : ""}`} aria-label={`${marker.code}: ${marker.status}${marker.hot ? ", urgent deadline" : ""}`}>
          <i aria-hidden="true" />
          <span><b>{marker.code}</b> <span>{marker.status}</span></span>
        </Link>
      ))}
    </div>
  );
}
