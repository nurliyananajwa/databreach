// The night sky behind every page header: a few still stars, a few that
// twinkle, and now and then a shooting star. Decoration only (CSS in hub.css:
// "Page header"); nothing moves for people who ask for reduced motion.
export default function Sky() {
  return (
    <div className="hub-sky" aria-hidden="true">
      <i className="stars" />
      <i className="stars twinkle" />
      <i className="shooting" />
    </div>
  );
}
