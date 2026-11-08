// Decorative hand-drawn doodles in the side margins. Hidden on narrow screens.
const S = { fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round" };

export default function Doodles({ back = false }) {
  return (
    <div className="doodles">
      <div aria-hidden="true">
      <svg className="doodle d-fish" viewBox="0 0 122 72" {...S}>
        <path d="M12 36C30 10 76 10 96 36C76 62 30 62 12 36Z" />
        <path d="M96 36L116 20L112 36L116 52Z" />
        <path d="M52 18C58 8 70 8 72 16" />
        <path d="M54 30q6 6 0 12M64 30q6 6 0 12M74 30q6 6 0 12" />
        <path d="M14 39q4 3 8 0" />
        <circle cx="33" cy="31" r="3" />
        <circle cx="7" cy="18" r="3" /><circle cx="3" cy="8" r="2" />
      </svg>

      <svg className="doodle d-flower" viewBox="0 0 100 130" {...S}>
        {[0, 72, 144, 216, 288].map((a) => (
          <ellipse key={a} cx="50" cy="20" rx="10" ry="15" transform={`rotate(${a} 50 40)`} />
        ))}
        <circle cx="50" cy="40" r="6" />
        <path d="M50 56C48 80 56 100 50 126" />
        <path d="M52 88C70 78 84 84 88 96C74 100 60 98 52 88Z" />
        <path d="M48 102C30 94 16 100 12 112C26 116 40 114 48 102Z" />
      </svg>

      <svg className="doodle d-star1" viewBox="0 0 40 40" {...S}><path d="M20 2L24 16L38 20L24 24L20 38L16 24L2 20L16 16Z" /></svg>
      <svg className="doodle d-star2" viewBox="0 0 40 40" {...S}><path d="M20 2L24 16L38 20L24 24L20 38L16 24L2 20L16 16Z" /></svg>
      <svg className="doodle d-wave" viewBox="0 0 84 24" {...S}><path d="M2 12q10-14 20 0t20 0t20 0t20 0" /></svg>
      <svg className="doodle d-arrow" viewBox="0 0 96 48" {...S}><path d="M4 42C30 4 70 4 92 34M80 30L92 34L90 20" /></svg>
      <svg className="doodle d-flower2" viewBox="0 0 100 130" {...S}>
        {[0, 72, 144, 216, 288].map((a) => (
          <ellipse key={a} cx="50" cy="20" rx="8" ry="13" transform={`rotate(${a} 50 40)`} />
        ))}
        <circle cx="50" cy="40" r="5" />
        <path d="M50 54C52 80 44 100 50 126" />
        <path d="M48 90C30 80 16 86 12 98C26 102 40 100 48 90Z" />
      </svg>
      </div>
      {back && <a className="doodle-back" href="#/">← Back</a>}
    </div>
  );
}