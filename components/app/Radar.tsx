// Home's header: a big radar dish seen at an angle, its far side fading into
// the night sky, a bright rim on the near edge, a thin line of light dropping
// onto its centre and faint light rays from the top-left corner. The beam
// turns once every six seconds with a soft trail; the dots glow and ripple as
// it passes. The coral dot is the most urgent Commissioner deadline. With no
// deadline running all dots are calm blue. Decoration only: the same facts are
// in words in the header and the cards.
export default function Radar({ deadline }: { deadline: "hot" | "calm" | null }) {
  return (
    <div className="hub-radar" aria-hidden="true">
      <i className="rays" />
      <i className="under" />
      <div className="dish">
        <i className="face" />
        <i className="rings" />
        <i className="spokes" />
        <i className="ticks" />
        <i className="sweep" />
        <i className="dot d1" />
        <i className="dot d2" />
        <i className="dot d3" />
        {deadline && <i className={`dot deadline${deadline === "hot" ? " hot" : ""}`} />}
        <i className="fade" />
        <i className="core" />
      </div>
      <i className="beam" />
    </div>
  );
}
