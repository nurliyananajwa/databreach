// Home's header: a radar scanning the sky. The beam turns once every six
// seconds; the coral dot is the most urgent Commissioner deadline and pulses
// when the beam passes it. With no deadline running the radar is calm.
// Decoration: the same facts are in words in the header and the cards.
export default function Radar({ alert }: { alert?: { label: string; hot: boolean } | null }) {
  return (
    <div className="hub-radar" aria-hidden="true">
      <div className="disc">
        <i className="rings" />
        <i className="spokes" />
        <i className="sweep" />
        {alert && <i className={`blip main${alert.hot ? " hot" : ""}`} />}
        <i className="blip b2" />
        <i className="blip b3" />
        <i className="core" />
      </div>
      {alert && <span className="hub-glass label">{alert.label}</span>}
    </div>
  );
}
