import '../styles/content-manager.css';

// Graph-paper cover, tinted per grade; a course image replaces it when there is one.
export default function GradeCover({ grade, image, className = '' }) {
  return (
    <span className={`grade-cover ${className}`} data-grade={grade || undefined}>
      <span aria-hidden="true" className="grade-cover-number">{grade || '?'}</span>
      {image && <img key={image} src={image} alt="" loading="lazy" onError={event => { event.currentTarget.hidden = true; }} />}
    </span>
  );
}
