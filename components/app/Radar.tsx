// Home's header: a radar dish scanning the sky. Two rims under the dish
// give it thickness, a column of light rises from its centre, and the beam
// turns once every six seconds. The coral pin is the most urgent Commissioner
// deadline; it pulses when the beam passes. With no deadline running the
// radar is calm. Decoration: the same facts are in words in the header and
// the cards.
//
// Speed: the dish and its rims are flat layers, each simply tilted, and the
// column and pin are drawn upright on top (real 3D layering halved the frame
// rate on slower computers).
export default function Radar({ alert }: { alert?: { label: string; hot: boolean } | null }) {
  return (
    <div className="hub-radar" aria-hidden="true">
      <i className="glow" />
      <i className="dish edge e2" />
      <i className="dish edge e1" />
      <div className="dish disc">
        <i className="rings" />
        <i className="spokes" />
        <i className="ticks" />
        <i className="sweep" />
        <i className="blip b2" />
        <i className="blip b3" />
        {alert && <i className={`ring${alert.hot ? " hot" : ""}`} />}
        <i className="core" />
      </div>
      <i className="pillar" />
      {alert && <i className={`pin${alert.hot ? " hot" : ""}`} />}
      {alert && <span className="hub-glass label">{alert.label}</span>}
    </div>
  );
}
