export default function ModuleBanner({ image, eyebrow, title, copy, stat, statLabel, action, position = 'center' }) {
  return (
    <section className="module-banner">
      <div className="module-banner__copy">
        <span className="eyebrow">{eyebrow}</span>
        <h2>{title}</h2>
        {copy ? <p>{copy}</p> : null}
        <div className="module-banner__foot">
          {stat ? <div><strong>{stat}</strong><span>{statLabel}</span></div> : null}
          {action}
        </div>
      </div>
      <div className="module-banner__photo">
        <img src={image} alt="" loading="lazy" style={{ objectPosition: position }} />
        <span className="module-banner__shade" aria-hidden="true" />
      </div>
    </section>
  );
}
